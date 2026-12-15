"""Queue a reviewed Raw Compose in the explicitly configured Dokploy staging service."""
import json
import os
from pathlib import Path
import sys
from urllib.parse import urlsplit, urlencode
from urllib.request import Request, build_opener, HTTPRedirectHandler


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None  # Never forward the API credential to a redirected host.


def deliver(compose, env=os.environ, call=None):
    base = env['DOKPLOY_URL'].rstrip('/')
    url = urlsplit(base)
    if url.scheme != 'https' or not url.netloc or url.username or url.password or url.query or url.fragment or url.path:
        raise ValueError('Usar el origen HTTPS del panel Dokploy.')
    identifier = env['DOKPLOY_COMPOSE_ID']
    environment = env['DOKPLOY_ENVIRONMENT_ID']
    if not identifier or not environment or '# Cenit Dokploy /fasol/cenit' not in compose:
        raise ValueError('Falta el destino explícito de Cenit.')

    def request(endpoint, body=None):
        data = None if body is None else json.dumps(body).encode()
        req = Request(base + '/api/' + endpoint, data=data, headers={
            'x-api-key': env['DOKPLOY_API_KEY'], 'Content-Type': 'application/json',
        })
        with build_opener(NoRedirect).open(req, timeout=30) as response:
            return json.load(response)

    call = call or request
    current = call('compose.one?' + urlencode({'composeId': identifier}))
    if current.get('composeId') != identifier or current.get('environmentId') != environment or current.get('sourceType') != 'raw' or current.get('composeType') != 'docker-compose' or '# Cenit Dokploy /fasol/cenit' not in current.get('composeFile', ''):
        raise ValueError('El servicio no corresponde al destino Raw Compose preparado.')
    # Do not send env, domain, volume or project settings: they remain managed in Dokploy.
    call('compose.update', {'composeId': identifier, 'composeFile': compose})
    updated = call('compose.one?' + urlencode({'composeId': identifier}))
    if updated.get('composeFile') != compose:
        raise ValueError('Dokploy no confirmó el Compose revisado.')
    call('compose.deploy', {'composeId': identifier, 'title': 'Cenit ' + env['GITHUB_SHA'], 'freshVolumes': False})


if __name__ == '__main__':
    try:
        deliver(Path(sys.argv[1]).read_text(encoding='utf-8'))
    except Exception:
        sys.exit('No se confirmó la solicitud a Dokploy. Revisar conectividad, destino y credencial; no se muestran respuestas privadas. Puede haberse actualizado el Compose: comprobar el panel antes de repetir.')
    print('Despliegue solicitado a Dokploy; comprobar su resultado y el recorrido HTTPS en el destino.')
