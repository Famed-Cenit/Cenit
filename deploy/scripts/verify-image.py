"""Smoke-test the actual release image with separate migration/runtime roles.

Does not replace application unit/integration/E2E tests. Temporary resources are
limited to this invocation; catalogue loading is tested only in its disposable DB.
Never prune or access the VM database; no accounts or histories are prepared.
"""
import argparse
import json
from pathlib import Path
import re
import secrets
import subprocess
import tempfile
import time
import uuid

ROOT = Path(__file__).resolve().parents[2]


class ImageCheck:
    def __init__(self, engine, image, revision):
        self.engine, self.image, self.revision = engine, image, revision
        self.prefix = 'cenit-check-' + uuid.uuid4().hex[:12]
        self.network = self.prefix + '-net'
        self.database = self.prefix + '-db'
        self.application = self.prefix + '-app'
        self.proxy = self.prefix + '-proxy'
        self.phase = 'metadata'

    def run(self, *args, input_text=None, timeout=120):
        result = subprocess.run([self.engine, *args], input=input_text, text=True,
                                capture_output=True, timeout=timeout)
        if result.returncode:
            # Never echo SQL, database URLs, complete container logs or credentials.
            if self.phase == 'nginx body limits':
                diagnostic = re.search(
                    r'^NGINX probe (GET|POST|PUT) /[a-z0-9/-]+ \([0-9]+ bytes\): '
                    r'expected HTTP [0-9]{3}, got (HTTP [0-9]{3}|[A-Z_0-9]+)$',
                    result.stderr, re.MULTILINE)
                if diagnostic:
                    raise RuntimeError(diagnostic[0])
            raise RuntimeError('Image verification command failed: ' + args[0] + ' (' + self.phase + ')')
        return result.stdout

    def wait_database(self):
        deadline = time.monotonic() + 90
        while time.monotonic() < deadline:
            try:
                # Authentication and schema existence, not just accepting TCP connections.
                result = self.run('exec', self.database, 'psql', '-U', 'cenit_admin',
                                  '-d', 'cenit_demo', '-Atc',
                                  "SELECT has_schema_privilege('cenit_app','cenit','USAGE')", timeout=10)
                if result.strip() == 't':
                    return
            except RuntimeError:
                pass
            time.sleep(1)
        raise RuntimeError('Temporary PostgreSQL did not initialize its limited roles.')

    def check_http(self):
        self.run('exec', self.application, 'node', '-e', r"""
(async () => {
 const r = await fetch('http://127.0.0.1:3000/health/ready', {signal:AbortSignal.timeout(4000)});
 if (r.status !== 200 || JSON.stringify(await r.json()) !== '{"status":"ready"}') process.exit(1);
 for (const path of ['/', '/login', '/compras', '/academico', '/administracion/compras/nueva']) {
  const page = await fetch('http://127.0.0.1:3000' + path, {signal:AbortSignal.timeout(4000)});
  if (page.status !== 200 || !page.headers.get('content-type')?.includes('text/html')) process.exit(1);
  const html = await page.text();
  const base = (process.env.CENIT_BASE_PATH ?? '/').replace(/\/$/, '');
  const scripts = [...html.matchAll(/src="([^"]+\.js)"/g)].map(match => match[1]);
  if (!scripts.length || scripts.some(src => !src.startsWith(base + '/assets/'))) process.exit(1);
  // Traefik strips the external prefix; assets must exist at their internal path.
  for (const src of scripts) {
   const asset = await fetch('http://127.0.0.1:3000' + src.slice(base.length), {signal:AbortSignal.timeout(4000)});
   if (asset.status !== 200 || !asset.headers.get('content-type')?.includes('javascript')) process.exit(1);
   await asset.arrayBuffer();
  }
 }
})().catch(() => process.exit(1));
""", timeout=25)

    def verify(self):
        metadata = json.loads(self.run('image', 'inspect', self.image))[0]
        labels = metadata['Config'].get('Labels') or {}
        if metadata.get('Os') != 'linux' or metadata.get('Architecture') != 'amd64':
            raise RuntimeError('Release image must be linux/amd64.')
        if metadata['Config'].get('User') != '1000:1000':
            raise RuntimeError('Runtime must use UID/GID 1000:1000.')
        if labels.get('org.opencontainers.image.source') != 'https://github.com/Famed-Cenit/Cenit':
            raise RuntimeError('Image source label does not match Cenit.')
        if labels.get('org.opencontainers.image.revision') != self.revision:
            raise RuntimeError('Image revision does not match the tested commit.')
        self.phase = 'packaged catalog and source hashes'
        self.run('run', '--rm', '--network=none', '--read-only', self.image,
                 'node', '/app/operations/db/seeds/load-academic.js', '--check')
        images = json.loads((ROOT / 'deploy/images.lock.json').read_text(encoding='utf-8'))
        with tempfile.TemporaryDirectory(prefix=self.prefix) as directory:
            files = Path(directory)
            files.chmod(0o700)
            for name in ('postgres', 'app', 'migrator'):
                value = secrets.token_hex(32)
                (files / (name + '-password')).write_text(value, encoding='utf-8')
                if name != 'postgres':
                    (files / (name + '-url')).write_text(
                        f'postgresql://cenit_{name}:{value}@db:5432/cenit_demo', encoding='utf-8')
            for file in files.iterdir():
                file.chmod(0o644)
            try:
                self.run('network', 'create', self.network)
                self.run('run', '-d', '--name', self.database, '--network', self.network,
                         '--network-alias', 'db', '--memory=512m', '--cpus=1',
                         '-e', 'POSTGRES_USER=cenit_admin', '-e', 'POSTGRES_DB=cenit_demo',
                         '-e', 'POSTGRES_PASSWORD_FILE=/run/secrets/postgres-password',
                         # Keep the host directory private (0700), but mount each
                         # file separately: PostgreSQL drops to its own UID and
                         # cannot traverse a host-owned 0700 directory on Linux.
                         '-v', f'{files / "postgres-password"}:/run/secrets/postgres-password:ro',
                         '-v', f'{files / "app-password"}:/run/secrets/app-password:ro',
                         '-v', f'{files / "migrator-password"}:/run/secrets/migrator-password:ro',
                         '-v', f'{ROOT / "deploy/local/init-db.sh"}:/docker-entrypoint-initdb.d/10-cenit.sh:ro',
                         images['postgres'])
                self.wait_database()
                permission = self.run('exec', self.database, 'psql', '-U', 'cenit_admin',
                                      '-d', 'cenit_demo', '-Atc',
                                      "SELECT has_schema_privilege('cenit_app','cenit','CREATE')")
                if permission.strip() != 'f':
                    raise RuntimeError('Runtime must not create schema objects.')
                for _ in range(2):
                    self.run('run', '--rm', '--network', self.network, '--memory=512m',
                             '--cpus=1', '-e', 'DATABASE_URL_FILE=/run/secrets/database-url',
                             '-v', f'{files / "migrator-url"}:/run/secrets/database-url:ro',
                             self.image, 'node', '/app/deploy/migrate.cjs', timeout=180)
                self.phase = 'explicit catalog publication'
                empty = self.run('exec', self.database, 'psql', '-U', 'cenit_admin',
                                 '-d', 'cenit_demo', '-Atc',
                                 'SELECT count(*) FROM cenit.academic_versions')
                if empty.strip() != '0':
                    raise RuntimeError('Migration must not publish a catalog.')
                for _ in range(2):
                    self.run('run', '--rm', '--read-only', '--network', self.network,
                             '--memory=384m', '-e', 'DATABASE_URL_FILE=/run/secrets/database-url',
                             '-v', f'{files / "migrator-url"}:/run/secrets/database-url:ro',
                             self.image, 'node', '/app/operations/db/seeds/load-academic.js', '--publish')
                counts = self.run('exec', self.database, 'psql', '-U', 'cenit_admin',
                                  '-d', 'cenit_demo', '-Atc', """
SELECT json_build_array(
 (SELECT count(*) FROM cenit.academic_versions WHERE version='diagrama-r2' AND status='published'),
 (SELECT count(*) FROM cenit.academic_courses),
 (SELECT count(*) FROM cenit.academic_prerequisite_edges),
 (SELECT sum(credits)::int FROM cenit.academic_courses),
 (SELECT count(*) FROM cenit.accounts),
 (SELECT count(*) FROM cenit.academic_enrollments))
""")
                if json.loads(counts) != [1, 52, 43, 305, 0, 0]:
                    raise RuntimeError('Catalog loading must be complete, repeatable and leave identities/history untouched.')
                self.phase = 'runtime HTTP'
                self.run('run', '-d', '--name', self.application, '--network', self.network,
                         '--network-alias', 'cenit-app',
                         '--memory=512m', '--cpus=1', '-e', 'DATABASE_URL_FILE=/run/secrets/database-url',
                         '-v', f'{files / "app-url"}:/run/secrets/database-url:ro', self.image)
                deadline = time.monotonic() + 90
                while True:
                    try:
                        self.check_http()
                        break
                    except RuntimeError:
                        if time.monotonic() >= deadline:
                            raise RuntimeError('Release image did not satisfy HTTP readiness/HTML contract.')
                        time.sleep(2)
                self.run('run', '-d', '--name', self.proxy, '--network', self.network,
                         '--network-alias', 'proxy', '--user', '101:101', '--read-only',
                         '--tmpfs', '/var/cache/nginx:rw,size=64m,mode=1777',
                         '--tmpfs', '/var/run:rw,size=1m,mode=1777', '--memory=128m',
                         '-v', f'{ROOT / "deploy/nginx/cenit.conf"}:/etc/nginx/conf.d/default.conf:ro',
                         '--entrypoint', 'nginx', images['nginx'], '-g', 'daemon off;')
                self.phase = 'nginx configuration'
                self.run('exec', self.proxy, 'nginx', '-t')
                self.phase = 'nginx body limits'
                self.run('exec', self.application, 'node', '-e', """
const http = require('node:http');
function request(method, path, bytes, expected) {
 const headers = {'Content-Type':'application/json','Content-Length':bytes};
 if (expected === 413) headers.Expect = '100-continue';
 return new Promise((resolve,reject) => {
  const r=http.request({hostname:'proxy',port:8080,path,method,headers,agent:false}, response => {
   response.on('error',reject);
   response.resume();
   response.on('end',()=>resolve(response.statusCode));
  });
  r.on('error',reject);
  r.setTimeout(4000,()=>r.destroy(Object.assign(new Error(),{code:'TIMEOUT'})));
  if(expected === 413) {
   // Nginx can reject Content-Length before reading a body. Do not race that
   // response by uploading the oversized request and risking a socket reset.
   r.once('continue',()=>r.destroy(Object.assign(new Error(),{code:'UNEXPECTED_CONTINUE'})));
   r.flushHeaders();
  } else {
   r.end('x'.repeat(bytes));
  }
 });
}
async function outcome(method,path,bytes,expected) {
 try {
  return 'HTTP ' + await request(method,path,bytes,expected);
 } catch(error) {
  return /^[A-Z_0-9]+$/.test(error.code ?? '') ? error.code : 'REQUEST_ERROR';
 }
}
function assertStatus(method,path,bytes,expected,actual) {
 if(actual !== 'HTTP ' + expected) {
  throw new Error(`NGINX probe ${method} ${path} (${bytes} bytes): expected HTTP ${expected}, got ${actual}`);
 }
}
(async()=>{
 // nginx -t checks syntax in a separate process, not readiness of the listener.
 const deadline=Date.now()+15000;
 let ready;
 do {
  ready=await outcome('GET','/health/ready',0,200);
  if(ready === 'HTTP 200' || Date.now() >= deadline) break;
  await new Promise(resolve=>setTimeout(resolve,250));
 } while(true);
 assertStatus('GET','/health/ready',0,200,ready);
 const purchases='/api/v1/purchases';
 const edit=purchases+'/123e4567-e89b-12d3-a456-426614174000';
 const extractions=purchases+'/extractions';
 // With no session, a permitted body reaches authentication.
 for(const [method,path,bytes,expected] of [
  ['POST',purchases,200*1024,401],
  ['PUT',edit,200*1024,401],
  ['POST',extractions,2*1024*1024,401],
  ['POST',purchases,513*1024,413],
  ['PUT',edit,513*1024,413],
  ['POST',extractions,6*1024*1024+1,413],
  ['GET',purchases,200*1024,413],
  ['POST','/api/v1/auth/login',200*1024,413]]) {
   assertStatus(method,path,bytes,expected,await outcome(method,path,bytes,expected));
 }
})().catch(error=>{ console.error(error.message); process.exitCode=1; });
""", timeout=60)
                self.run('stop', '--time', '10', self.database)
                self.phase = 'database disconnect'
                # Allow pools to observe disconnects, then require readiness to reject DB failure.
                self.run('exec', self.application, 'node', '-e', """
(async () => {
 for (let i=0; i<10; i++) {
  const r = await fetch('http://127.0.0.1:3000/health/ready',{signal:AbortSignal.timeout(4000)});
  if (r.status === 503) return;
  await new Promise(resolve => setTimeout(resolve, 1000));
 }
 process.exit(1);
})().catch(() => process.exit(1));
""", timeout=50)
                self.run('start', self.database)
                self.phase = 'database recovery'
                self.wait_database()
                # The pool reconnects on its own schedule after PostgreSQL returns.
                deadline = time.monotonic() + 60
                while True:
                    try:
                        self.check_http()
                        break
                    except RuntimeError:
                        if time.monotonic() >= deadline:
                            raise RuntimeError('Application did not recover after the database returned.')
                        time.sleep(2)
            finally:
                for name in (self.proxy, self.application, self.database):
                    subprocess.run([self.engine, 'rm', '-f', '-v', name], capture_output=True, timeout=30)
                subprocess.run([self.engine, 'network', 'rm', self.network], capture_output=True, timeout=30)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--engine', choices=['docker', 'podman'], default='docker')
    parser.add_argument('--image', required=True)
    parser.add_argument('--revision', required=True)
    args = parser.parse_args()
    if not re.fullmatch(r'[0-9a-f]{40}', args.revision):
        parser.error('revision must be a full lowercase Git commit SHA')
    try:
        ImageCheck(args.engine, args.image, args.revision).verify()
    except (RuntimeError, OSError, ValueError, subprocess.TimeoutExpired) as error:
        print('Image verification failed: ' + str(error) if isinstance(error, RuntimeError)
              else 'Image verification failed; check runtime and image configuration.')
        return 1
    print('Image verified with limited roles, repeatable migration and database-dependent readiness.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
