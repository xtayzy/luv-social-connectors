// The package must ship without files from outside n8n/, so the shared helper is copied in
// (generated, gitignored). Single source: ../shared/idempotency.ts.
import { copyFileSync, mkdirSync } from 'node:fs';
mkdirSync(new URL('../src/shared/', import.meta.url), { recursive: true });
copyFileSync(new URL('../../shared/idempotency.ts', import.meta.url), new URL('../src/shared/idempotency.ts', import.meta.url));
