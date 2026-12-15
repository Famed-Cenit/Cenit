import { defineConfig } from '@playwright/test';
import auth from './playwright.auth.config.js';
export default defineConfig({ ...auth, testMatch: 'dokploy.spec.ts',
  use: { ...auth.use, baseURL: 'http://127.0.0.1:5174/fasol/cenit/' },
  webServer: { ...auth.webServer!, command: 'node --import tsx tests/e2e/support/server.ts',
    url: 'http://127.0.0.1:5174/fasol/cenit/',
    env: { CENIT_E2E_RUNTIME: 'production', CENIT_BASE_PATH: '/fasol/cenit' },
  },
});
