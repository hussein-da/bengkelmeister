// statischer build ohne relay, unter windows, macos und linux gleich
import { execSync } from 'node:child_process';

const env = { ...process.env, VITE_STATIC: '1', BASE_PATH: process.env.BASE_PATH ?? '/gikm/' };
execSync('npx vite build', { env, stdio: 'inherit' });
await import('./pages-404.mjs');
