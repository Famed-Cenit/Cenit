import staticFiles from '@fastify/static';
import { existsSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { join } from 'node:path';

export function registerFrontend(app: FastifyInstance, root: string) {
  if (!existsSync(join(root, 'index.html'))) throw new Error('Falta el frontend compilado. Ejecuta npm run build.');
  app.register(staticFiles, { root, wildcard: false, index: false, dotfiles: 'deny' });
  // Lo compilado lleva un código de su contenido en el nombre, así que el navegador puede guardarlo un año.
  // La página, los datos y los errores siguen con el `no-store` general.
  app.addHook('onSend', async (request, reply) => {
    if (request.url.startsWith('/assets/') && [200, 304].includes(reply.statusCode)) reply.header('Cache-Control', 'public, max-age=31536000, immutable');
  });
  app.setNotFoundHandler((request, reply) => {
    const path = request.url.split('?')[0]!;
    const reserved = /^\/(?:api|health|assets)(?:\/|$)/.test(path);
    const legacy = path === '/prototipo.html';
    const known = legacy || path === '/' || path === '/login' || path === '/compras' || path === '/academico' || /^\/administracion(?:\/|$)/.test(path);
    if (['GET', 'HEAD'].includes(request.method) && !reserved && (!path.includes('.') || legacy) &&
        (known || request.headers.accept?.includes('text/html'))) return reply.type('text/html').sendFile('index.html');
    return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Recurso inexistente.', requestId: request.id } });
  });
}
