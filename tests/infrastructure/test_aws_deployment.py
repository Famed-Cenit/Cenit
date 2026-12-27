"""The AWS boundary rejects PRs, foreign images and untrusted branches; names come from one configuration."""
import base64
import importlib.util
import hashlib
import io
import json
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import tarfile
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('aws_delivery', ROOT/'deploy/aws/run-command-aws.py')
delivery = importlib.util.module_from_spec(spec)
spec.loader.exec_module(delivery)
CONFIG = json.loads((ROOT/'deploy/aws/config.json').read_text())


class AwsDeliveryTests(unittest.TestCase):
    def setUp(self):
        self.environment = {
            'GITHUB_REF_NAME': 'main', 'GITHUB_REPOSITORY': 'Famed-Cenit/Cenit',
            'GITHUB_EVENT_NAME': 'push', 'GITHUB_SHA': 'a'*40,
            'GITHUB_RUN_NUMBER': '12', 'GITHUB_ACTOR': 'example',
            'CENIT_APP_IMAGE': 'ghcr.io/famed-cenit/cenit@sha256:'+'b'*64,
            'CENIT_OCR_IMAGE': 'ghcr.io/famed-cenit/cenit-ocr@sha256:'+'c'*64,
            'CENIT_BACKUP_BUCKET': 'cenit-test-ciphertext',
            'CENIT_BACKUP_AGE_RECIPIENT': 'age1example',
        }

    def test_branch_maps_to_exact_origin_and_environment(self):
        production = delivery.deployment(self.environment)
        staging = delivery.deployment({**self.environment, 'GITHUB_REF_NAME': 'develop'})
        self.assertIn('CENIT_ENV=production', production)
        self.assertIn('CENIT_ORIGIN=https://cenit.gaelo.tech', production)
        self.assertIn('CENIT_HTTP_PORT=8081', production)
        self.assertIn('CENIT_ENV=staging', staging)
        self.assertIn('CENIT_ORIGIN=https://develop.cenit.gaelo.tech', staging)
        self.assertIn('CENIT_HTTP_PORT=8082', staging)
        self.assertIn('CENIT_GHCR_PARAMETER=/cenit/aws/ghcr-pull-token/production', production)
        self.assertIn('CENIT_GHCR_PARAMETER=/cenit/aws/ghcr-pull-token/staging', staging)
        self.assertNotIn('GH_TOKEN', production)

    def test_untrusted_identity_or_mutable_image_is_rejected(self):
        for key, value in [('GITHUB_EVENT_NAME', 'pull_request'), ('GITHUB_REF_NAME', 'feat/aws-deploy'),
                           ('GITHUB_REPOSITORY', 'other/Cenit'), ('GITHUB_SHA', 'bad'),
                           ('GITHUB_RUN_NUMBER', '0'), ('CENIT_APP_IMAGE', 'ghcr.io/famed-cenit/cenit:latest'),
                           ('CENIT_OCR_IMAGE', 'ghcr.io/other/ocr@sha256:'+'c'*64),
                           ('CENIT_BACKUP_BUCKET', ''), ('CENIT_BACKUP_AGE_RECIPIENT', 'invalid')]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                delivery.deployment({**self.environment, key: value})

    def test_caddyfile_is_generated_from_the_single_configuration(self):
        caddy = delivery.caddyfile(CONFIG)
        for name, port in (('production', 8081), ('staging', 8082)):
            for host in CONFIG['environments'][name]['hosts']:
                self.assertIn(host, caddy)
            self.assertIn('reverse_proxy 127.0.0.1:%d' % port, caddy)
        self.assertEqual(caddy.count('X-Robots-Tag'), 1)
        self.assertEqual(caddy.count('encode zstd gzip'), 2)
        self.assertNotIn('azure.com', caddy)

    def test_names_are_not_hardcoded_outside_the_configuration(self):
        for path in ('deploy/aws/run-command-aws.py', 'deploy/aws/deploy.sh', 'deploy/aws/cloud-init.yaml'):
            text = (ROOT/path).read_text()
            self.assertNotIn('dpdns.org', text, path)
            self.assertNotIn('cloudapp.azure.com', text, path)

    def test_release_workflow_deploys_only_to_aws(self):
        workflow = (ROOT/'.github/workflows/release.yml').read_text()
        aws = workflow.split('\n  deploy-aws:\n', 1)[1]
        self.assertEqual(workflow.count('\n    environment:'), 1)
        self.assertNotIn('CENIT_DEPLOY_TARGET', workflow)
        self.assertNotIn('azure/login', workflow)
        self.assertNotIn('azure/run-command.py', workflow)
        self.assertIn("'aws-production' || 'aws-staging'", aws)
        self.assertIn('run: python3 deploy/aws/run-command-aws.py', aws)
        self.assertNotIn('id-token: write', aws)
        self.assertIn('aws-actions/configure-aws-credentials@', aws)
        self.assertIn('secrets.CENIT_AWS_SECRET_ACCESS_KEY', aws)
        self.assertNotIn('AWS_SECRET_ACCESS_KEY:', aws)

    def test_registry_token_is_read_from_parameter_store_not_the_command(self):
        deploy = (ROOT/'deploy/aws/deploy.sh').read_text()
        self.assertIn('aws ssm get-parameter', deploy)
        self.assertIn('--with-decryption', deploy)
        self.assertNotIn('registry_token=$CENIT', deploy)

    def test_delivery_cleans_images_only_after_it_is_committed(self):
        command = delivery.deployment(self.environment)
        payload = command.split("printf '%s' ", 1)[1].split(' | base64 -d', 1)[0]
        with tarfile.open(fileobj=io.BytesIO(base64.b64decode(shlex.split(payload)[0]))) as bundle:
            self.assertIn('clean-images.sh', bundle.getnames())
        committed = (ROOT/'deploy/aws/deploy.sh').read_text().split('rm migration-blocked\n', 1)[1]
        cleanup = committed.index('bash "$BUNDLE_ROOT/clean-images.sh" /opt/cenit ||')
        self.assertLess(committed.index('\nconfigured=false\n'), cleanup)
        self.assertLess(committed.index('\ncaddy_configured=false\n'), cleanup)

    def test_only_images_that_no_environment_needs_are_removed(self):
        app, ocr = 'ghcr.io/famed-cenit/cenit', 'ghcr.io/famed-cenit/cenit-ocr'

        def reference(repository, letter):
            return repository+'@sha256:'+letter*64

        with tempfile.TemporaryDirectory(prefix='cenit-images-test-') as directory:
            root = Path(directory)
            for name, installed, previous in [('staging', 'a', 'b'), ('production', 'c', 'd')]:
                (root/name).mkdir()
                for file, letter in [('.env', installed), ('previous.env', previous)]:
                    (root/name/file).write_text(f'CENIT_ENV={name}\n'
                                                f'CENIT_APP_IMAGE={reference(app, letter)}\n'
                                                f'CENIT_OCR_IMAGE={reference(ocr, letter)}\n')
            (root/'bin').mkdir()
            docker = root/'bin'/'docker'
            # Six versions per repository plus one without digest; a container still uses version f.
            docker.write_text(r'''#!/bin/bash
set -eu
last=${@: -1}
case "$1 $2" in
  'image inspect') printf '%s\n' "${last#*@}" ;;
  'image ls')
    for letter in a b c d e f; do
      digest="sha256:$(printf "$letter%.0s" {1..64})"
      printf '%s %s@%s\n' "$digest" "$last" "$digest"
    done
    printf 'sha256:local %s@<none>\n' "$last" ;;
  'image rm') [[ $3 != *sha256:f* ]] || exit 1; echo "$3" >> removed ;;
  *) exit 1 ;;
esac
''')
            docker.chmod(0o700)
            env = {**os.environ, 'PATH': str(root/'bin')+os.pathsep+os.environ['PATH'],
                   'CENIT_APP_IMAGE': reference(app, 'a'), 'CENIT_OCR_IMAGE': reference(ocr, 'a')}

            def clean():
                return subprocess.run(['bash', str(ROOT/'deploy/aws/clean-images.sh'), str(root)],
                                      cwd=root, env=env, check=True, capture_output=True, text=True)

            for marker in ('production/recovery-required.json', 'staging/migration-blocked'):
                with self.subTest(marker=marker):
                    (root/marker).write_text('')
                    self.assertIn('Old images kept', clean().stdout)
                    self.assertFalse((root/'removed').exists())
                    (root/marker).unlink()

            self.assertIn('removed: 2.', clean().stdout)
            self.assertEqual((root/'removed').read_text().split(), [reference(app, 'e'), reference(ocr, 'e')])

    @unittest.skipUnless(shutil.which('age') and shutil.which('age-keygen'), 'age is not installed')
    def test_backup_encrypts_readback_and_stops_on_corruption(self):
        with tempfile.TemporaryDirectory(prefix='cenit-backup-test-') as directory:
            root = Path(directory)
            (root/'backups').mkdir()
            (root/'bin').mkdir()
            identity = root/'identity'
            subprocess.run(['age-keygen', '-o', str(identity)], check=True, capture_output=True)
            recipient = subprocess.check_output(['age-keygen', '-y', str(identity)], text=True).strip()
            scripts = {
                'docker': '''#!/bin/bash
set -eu
case " $* " in
  *' pg_dump '*) printf 'fake purchase record';;
  *' pg_restore '*) [[ $(cat) == 'fake purchase record' ]];;
  *) exit 1;;
esac
''',
                'aws': '''#!/bin/bash
set -eu
args=("$@")
src=${args[${#args[@]}-2]}
dst=${args[${#args[@]}-1]}
case "$dst" in
  s3://cenit-test-only/cenit/staging/*) cp "$src" stored.age ;;
  -) if [[ ${SIMULATE_CORRUPTION:-} ]]; then printf 'corrupt'; else cat stored.age; fi ;;
  *) exit 1 ;;
esac
''',
            }
            for name, script in scripts.items():
                executable = root/'bin'/name
                executable.write_text(script)
                executable.chmod(0o700)
            env = {**os.environ, 'PATH': str(root/'bin')+os.pathsep+os.environ['PATH'],
                   'CENIT_BACKUP_BUCKET': 'cenit-test-only', 'CENIT_ENV': 'staging',
                   'CENIT_BACKUP_AGE_RECIPIENT': recipient, 'CENIT_AWS_REGION': 'us-east-2',
                   'CENIT_RUN_NUMBER': '1'}
            command = ['bash', str(ROOT/'deploy/aws/backup.sh')]
            result = subprocess.run(command, cwd=root, env=env, check=True, capture_output=True, text=True)
            uri, sha256 = result.stdout.split()
            self.assertTrue(uri.startswith('s3://cenit-test-only/cenit/staging/'))
            copy = root/'stored.age'
            self.assertEqual(hashlib.sha256(copy.read_bytes()).hexdigest(), sha256)
            plaintext = subprocess.check_output(['age', '-d', '-i', str(identity), str(copy)], text=True)
            self.assertEqual(plaintext, 'fake purchase record')
            saved = list((root/'backups').iterdir())
            self.assertEqual(len(saved), 1)
            self.assertEqual(saved[0].read_bytes(), copy.read_bytes())
            corrupt = subprocess.run(command, cwd=root, env={**env, 'SIMULATE_CORRUPTION': '1'},
                                     capture_output=True, text=True)
            self.assertNotEqual(corrupt.returncode, 0)
            self.assertEqual(corrupt.stdout, '')
            self.assertEqual(list((root/'backups').iterdir()), saved)
            scheduled = subprocess.run([*command, '--scheduled', 'staging'], cwd=root,
                                       env={**env, 'CENIT_ENV': 'production', 'CENIT_RUN_NUMBER': ''},
                                       check=True, capture_output=True, text=True)
            uri, sha256 = scheduled.stdout.split()
            self.assertTrue(uri.startswith('s3://cenit-test-only/cenit/staging/daily-'))
            self.assertEqual(hashlib.sha256(copy.read_bytes()).hexdigest(), sha256)
            self.assertEqual(list((root/'backups').iterdir()), saved)


if __name__ == '__main__':
    unittest.main()
