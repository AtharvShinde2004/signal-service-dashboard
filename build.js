import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { loadUsage } from './usage.js';

// GitHub Pages serves a snapshot of the same response as the local Node server.
cpSync('public', 'dist', { recursive: true });
mkdirSync('dist/api', { recursive: true });
writeFileSync('dist/api/usage.json', JSON.stringify(loadUsage()));
writeFileSync('dist/.nojekyll', '');
