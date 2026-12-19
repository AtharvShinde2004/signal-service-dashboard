import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { extname } from 'node:path';
import { loadUsage } from './usage.js';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain',
};

export function createApp() {
  const root = new URL('./public/', import.meta.url);
  const files = new Set(readdirSync(root));
  const usage = JSON.stringify(loadUsage());
  return createServer((req, res) => {
    const path = req.url.split('?')[0];
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    } else if (path === '/api/usage.json') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(usage);
    } else {
      const name = path === '/' ? 'index.html' : path.slice(1);
      if (!files.has(name)) return res.writeHead(404).end('Not found');
      res.writeHead(200, { 'Content-Type': types[extname(name)] }).end(readFileSync(new URL(name, root)));
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 3000);
  createApp().listen(port, '127.0.0.1', () => console.log(`Signal is running at http://127.0.0.1:${port}`));
}
