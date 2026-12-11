"""Find observed elective assignments in the reviewed Argos backup."""
import argparse
from collections import defaultdict
from decimal import Decimal
from hashlib import file_digest
import json
import os
from pathlib import Path

from argos_archive import decode, documents
from extract_argos import compact_rut, normalize_name
from review_argos_prerequisites import SOURCE_HASH

CATALOG = '202610'


def observed_attempt(row, course):
    period, nrc, status = row.get('period'), row.get('nrc'), row.get('status')
    if not course or not period or not nrc or status not in {'APROBADO', 'REPROBADO', 'INSCRITO'}:
        return None
    grade = row.get('grade')
    score = Decimal(str(grade).replace(',', '.')) if grade is not None else None
    if (status == 'INSCRITO') != (score is None):
        return None
    return course, str(period), str(nrc), status, score


def find_assignments(file):
    file = Path(file)
    before = file.stat()
    with file.open('rb') as stream:
        digest = file_digest(stream, 'sha256').hexdigest()
    if digest != SOURCE_HASH:
        raise ValueError('El cotejo de electivas requiere el respaldo revisado.')

    def rows(collection, keys):
        for database, _, raw in documents(file, {collection}):
            if database != 'bi_salud':
                raise ValueError('Base de origen inesperada.')
            yield decode(raw, keys)

    career = next(row for row in rows('careers', {'_id', 'code', 'name'})
                  if normalize_name(row['name']) == 'nutricion y dietetica')
    career_ids = {career['_id'], career['code']}
    slots = {row['course']: set(row['options']) for row in rows('curriculums', {'career', 'catalog', 'course', 'options'})
             if row['career'] in career_ids and row['catalog'] == CATALOG}
    students = {row['_id']: compact_rut(row['rut']) for row in rows('students', {'_id', 'career', 'careerCatalog', 'rut'})
                if row['career'] in career_ids and row['careerCatalog'] == CATALOG}
    ruts = set(students.values())
    if len(slots) != 52 or len(students) != 56 or len(ruts) != len(students):
        raise ValueError('El alcance del piloto académico cambió.')

    histories = defaultdict(list)
    for row in rows('studenthistories', {'_id', 'student', 'course', 'period', 'nrc', 'status', 'grade', 'excluded'}):
        rut = compact_rut(row['student'])
        if rut not in ruts or row['excluded'] or row['course'] in slots:
            continue
        attempt = observed_attempt(row, row['course'])
        if attempt:
            histories[rut, attempt].append(row['_id'])

    candidates = defaultdict(set)
    for cache in rows('advancementcaches', {'student', 'futureProjection', 'advancement'}):
        if cache['futureProjection'] is not False:
            continue
        identity = cache['student']
        rut = students.get(identity) or compact_rut(identity)
        if rut not in ruts:
            continue
        for row in cache['advancement']:
            if row.get('projection') not in (False, None):
                continue
            slot = (row.get('originalCourse') or {}).get('code')
            actual = (row.get('enrolledCourse') or {}).get('code')
            if actual in slots or actual not in slots.get(slot, set()):
                continue
            attempt = observed_attempt(row, actual)
            if not attempt:
                continue
            matching = histories.get((rut, attempt), [])
            if len(matching) == 1:
                candidates[matching[0]].add((slot, *attempt))

    matches = []
    for source_id, evidence in sorted(candidates.items()):
        if len(evidence) == 1:
            slot, course, period, _, status, grade = next(iter(evidence))
            matches.append({'sourceId': source_id, 'sourceCourse': course, 'period': period, 'sourceStatus': status,
                            'grade': format(grade, 'f') if grade is not None else None, 'optionCourse': slot})
    after = file.stat()
    if (before.st_size, before.st_mtime_ns) != (after.st_size, after.st_mtime_ns):
        raise ValueError('El respaldo cambió durante la lectura.')
    return {'sourceHash': digest, 'catalog': CATALOG, 'matches': matches}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--archive', required=True)
    parser.add_argument('--stream', action='store_true')
    args = parser.parse_args()
    if args.stream and os.environ.get('CENIT_IMPORT_PIPE') != '1':
        raise ValueError('El transporte privado sólo se usa desde el cargador.')
    report = find_assignments(args.archive)
    print(json.dumps(report if args.stream else {'candidatos': len(report['matches'])}))
