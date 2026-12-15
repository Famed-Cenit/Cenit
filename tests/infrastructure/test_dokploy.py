"""Portable configuration and delivery boundary. All values and responses are fictitious."""
import importlib.util
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]


def module(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / 'deploy/dokploy' / (name + '.py'))
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


class DokployTests(unittest.TestCase):
    def test_portable_compose_pins_images_and_preserves_initializer_variables(self):
        prepare = module('prepare')
        text = prepare.render('ghcr.io/famed-cenit/cenit-dokploy@sha256:' + 'a' * 64, 'ghcr.io/famed-cenit/cenit-ocr@sha256:' + 'b' * 64)
        self.assertNotIn('file: ../local', text)
        self.assertIn('content: |', text)
        self.assertIn('$$POSTGRES_USER', text)
        self.assertNotIn('${CENIT_APP_IMAGE', text)
        with self.assertRaises(ValueError):
            prepare.render('ghcr.io/famed-cenit/cenit-dokploy:latest', '')

    def test_private_credentials_never_rotate_and_urls_use_the_matching_roles(self):
        prepare = module('prepare')
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / 'private.env'
            prepare.private_env(path)
            before = path.read_bytes()
            values = dict(line.split('=', 1) for line in path.read_text().splitlines())
            for role in ['APP', 'MIGRATOR']:
                self.assertIn(values[f'CENIT_{role}_PASSWORD'], values[f'CENIT_{role}_DATABASE_URL'])
            with self.assertRaises(FileExistsError):
                prepare.private_env(path)
            self.assertEqual(path.read_bytes(), before)

    def test_delivery_preserves_environment_and_refuses_another_service(self):
        deliver = module('deliver').deliver
        marker = '# Cenit Dokploy /fasol/cenit'
        state = {'composeId': 'fictional', 'environmentId': 'staging-fictional', 'sourceType': 'raw', 'composeType': 'docker-compose', 'composeFile': marker}
        calls = []

        def call(endpoint, body=None):
            calls.append((endpoint, body))
            if endpoint == 'compose.update':
                self.assertEqual(set(body), {'composeId', 'composeFile'})
                state['composeFile'] = body['composeFile']
            return state.copy()

        env = {'DOKPLOY_URL': 'https://dokploy.example.invalid', 'DOKPLOY_COMPOSE_ID': 'fictional', 'DOKPLOY_ENVIRONMENT_ID': 'staging-fictional', 'GITHUB_SHA': 'c' * 40}
        deliver(marker + '\n# reviewed candidate', env, call)
        self.assertEqual(calls[-1][0], 'compose.deploy')
        self.assertIs(calls[-1][1]['freshVolumes'], False)
        calls.clear(); state['environmentId'] = 'another-environment'
        with self.assertRaises(ValueError):
            deliver(marker, env, call)
        self.assertEqual(len(calls), 1)
        with self.assertRaises(ValueError):
            deliver(marker, {**env, 'DOKPLOY_URL': 'http://insecure.invalid'}, call)


if __name__ == '__main__':
    unittest.main()
