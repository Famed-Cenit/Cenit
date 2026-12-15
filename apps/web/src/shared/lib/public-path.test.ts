import { afterEach, expect, it, vi } from 'vitest';
import { publicPath } from './public-path.js';
import { api } from './http.js';

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
it('conserva raíz y antepone el montaje a API y enlaces externos al router', async () => {
  vi.stubEnv('BASE_URL', '/');
  expect(publicPath('/administracion')).toBe('/administracion');
  vi.stubEnv('BASE_URL', '/fasol/cenit/');
  expect(publicPath('/administracion?compra=123')).toBe('/fasol/cenit/administracion?compra=123');
  const fetch = vi.fn().mockResolvedValue(new Response('{}'));
  vi.stubGlobal('fetch', fetch);
  await api('/auth/session');
  expect(fetch).toHaveBeenCalledWith('/fasol/cenit/api/v1/auth/session', expect.objectContaining({ credentials: 'same-origin' }));
});
