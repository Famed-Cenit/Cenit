import { defineConfig } from '@playwright/test';
import auth from './playwright.auth.config.js';
export default defineConfig({ ...auth, testMatch: ['users.spec.ts', 'auth.spec.ts', 'google.spec.ts', 'academic.spec.ts', 'capture.spec.ts', 'ux.spec.ts', 'contextual-ux.spec.ts', 'purchase-summary.spec.ts', 'purchase-register.spec.ts', 'purchase-detail.spec.ts', 'purchase-export.spec.ts', 'personnel.spec.ts', 'assets.spec.ts'] });
