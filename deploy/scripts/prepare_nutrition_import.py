"""Prepare both reviewed cohorts in memory. Private transport only; never export rows."""
import argparse
import json
import os
import sys
from extract_argos import extract
from review_argos_options import find_assignments


def prepare(archive):
    datasets = []
    for catalog, expected, date, skip in [('202610', 56, '2026-11-29', False), ('201810', 110, '2026-12-14', True)]:
        data = extract(archive, 'NUTRICION Y DIETETICA', catalog, expected, date, skip)
        electives = find_assignments(archive, catalog, skip)
        if data['sourceHash'] != electives['sourceHash']:
            raise ValueError('Las fuentes no coinciden.')
        datasets.append({'data': data, 'electives': electives})
    return {'format': 1, 'datasets': datasets}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--archive', required=True)
    parser.add_argument('--stream', action='store_true')
    args = parser.parse_args()
    try:
        if args.stream and os.environ.get('CENIT_IMPORT_PIPE') != '1':
            raise ValueError('Transporte privado no habilitado.')
        result = prepare(args.archive)
        print(json.dumps(result if args.stream else [
            {'catalog': item['data']['sourceCatalog'], **item['data']['summary'], 'electiveCandidates': len(item['electives']['matches'])}
            for item in result['datasets']], ensure_ascii=True))
    except Exception:
        print('No se preparó Nutrición. Revisar respaldo, alcance e identidades; no se muestran registros.', file=sys.stderr)
        sys.exit(1)
