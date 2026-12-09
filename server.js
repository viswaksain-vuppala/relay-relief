import api from './api/relay.js';
import http from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { extname } from 'node:path';
import { pathToFileURL } from 'node:url';
export async function createServer() {
  const base = new URL('./public/', import.meta.url);
  const config = JSON.parse(await readFile(new URL('./vercel.json', import.meta.url), 'utf8'));
  const headers = Object.fromEntries(config.headers[0].headers.map(({
    key,
    value
  }) => [key, value]));
  const types = {
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.html': 'text/html',
    '.svg': 'image/svg+xml'
  };
  const files = new Map();
  for (const file of await readdir(base)) {
    const mime = types[extname(file)];
    if (mime) files.set('/' + file, {
      mime,
      body: await readFile(new URL(file, base))
    });
  }
  return http.createServer((req, res) => {
    const path = req.url.split('?')[0];
    if (path === '/api/relay') return api(req,res);
    const asset = files.get(path === '/' ? '/index.html' : path);
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405, {
        ...headers,
        Allow: 'GET, HEAD'
      });
      return res.end();
    }
    if (!asset) {
      res.writeHead(404, headers);
      return res.end('Not found');
    }
    res.writeHead(200, {
      ...headers,
      'Content-Type': asset.mime + '; charset=utf-8',
      'Content-Length': asset.body.length
    });
    res.end(req.method === 'HEAD' ? undefined : asset.body);
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 8080);
  const server = await createServer();
  server.listen(port, process.env.HOST || '127.0.0.1', () => console.log('Relay listening on port ' + port));
  process.on('SIGTERM', () => server.close());
}
