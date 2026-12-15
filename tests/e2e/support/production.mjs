// Disposable browser harness: use the compiled runtime, with a test-only login budget.
import { createRuntimeApp } from '../../../apps/api/dist/runtime.js';
import { createServer, request as httpRequest } from 'node:http';
const app = createRuntimeApp();
app.addHook('onRoute', route => {
  if (route.url === '/api/v1/auth/login') route.config = { ...route.config, rateLimit: { max: 100, timeWindow: '1 minute' } };
});
const base = (process.env.CENIT_BASE_PATH ?? '/').replace(/\/$/, '');
await app.listen({ host: '127.0.0.1', port: base ? 3173 : 5174 });
// Emulate Dokploy's StripPrefix without changing production routes or trusting forwarded headers.
const proxy = base ? createServer((req, res) => {
  const path = req.url?.split('?')[0];
  if (path !== base && !path?.startsWith(`${base}/`)) { res.writeHead(404); res.end(); return; }
  const internal = req.url.slice(base.length);
  const upstream = httpRequest({ hostname: '127.0.0.1', port: 3173, path: internal.startsWith('/') ? internal : `/${internal}`, method: req.method, headers: req.headers }, reply => {
    res.writeHead(reply.statusCode, reply.headers); reply.pipe(res);
  });
  upstream.on('error', () => { res.writeHead(502); res.end(); });
  req.pipe(upstream);
}).listen(5174, '127.0.0.1') : undefined;
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => { proxy?.close(); void app.close(); });
