"""Render a portable Raw Compose with pinned images; optionally create NEW private credentials."""
import argparse
import os
from pathlib import Path
import re
import secrets

ROOT = Path(__file__).resolve().parents[2]


def render(app, ocr):
    for image, name in [(app, 'cenit-dokploy'), (ocr, 'cenit-ocr')]:
        if not re.fullmatch(r'ghcr\.io/famed-cenit/' + name + r'@sha256:[0-9a-f]{64}', image):
            raise ValueError('Se requieren imágenes revisadas del proyecto, fijadas por digest.')
    text = (ROOT / 'deploy/dokploy/compose.yaml').read_text(encoding='utf-8')
    init = (ROOT / 'deploy/local/init-db.sh').read_text(encoding='utf-8').replace('$', '$$')
    text = text.replace('    file: ../local/init-db.sh', '    content: |\n' + ''.join('      ' + line + '\n' for line in init.splitlines()))
    return text.replace('${CENIT_APP_IMAGE:?}', app).replace('${CENIT_OCR_IMAGE:?}', ocr)


def private_env(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    values = {key: secrets.token_hex(32) for key in ['CENIT_DB_PASSWORD', 'CENIT_APP_PASSWORD', 'CENIT_MIGRATOR_PASSWORD', 'CENIT_CAPTURE_RECEIPT_KEY']}
    for role, key in [('app', 'APP'), ('migrator', 'MIGRATOR')]:
        values[f'CENIT_{key}_DATABASE_URL'] = f"postgresql://cenit_{role}:{values[f'CENIT_{key}_PASSWORD']}@db:5432/cenit_demo"
    # Never rotate a populated installation or reuse the local demo's secrets.
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w', encoding='utf-8') as stream:
        stream.write(''.join(f'{key}={value}\n' for key, value in values.items()))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--app-image')
    parser.add_argument('--ocr-image')
    parser.add_argument('--output', type=Path)
    parser.add_argument('--private-env', type=Path)
    args = parser.parse_args()
    try:
        if args.output:
            text = render(args.app_image or '', args.ocr_image or '')
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(text, encoding='utf-8')
        if args.private_env:
            private_env(args.private_env)
        if not args.output and not args.private_env:
            raise ValueError('Indicar --output o --private-env.')
    except (OSError, ValueError):
        parser.exit(1, 'No se preparó Dokploy. Revisar argumentos y archivos existentes; no se muestran ni rotan credenciales.\n')
    print('Configuración Dokploy preparada; no se imprimieron credenciales ni se inició un despliegue.')
