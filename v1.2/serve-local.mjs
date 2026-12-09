import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export function createLocalServer() {
  return createServer(async (request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname;
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    if (!['/', '/index.html', '/Milestone-Supabase-v1.2.html'].includes(path)) {
      response.writeHead(404).end();
      return;
    }
    try {
      const html = await readFile(new URL('./Milestone-Supabase-v1.2.html', import.meta.url));
      response.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
      }).end(request.method === 'HEAD' ? undefined : html);
    } catch {
      response.writeHead(500).end('File Milestone tidak bisa dibaca.');
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createLocalServer().listen(8000, 'localhost', () => {
    console.log('http://localhost:8000/Milestone-Supabase-v1.2.html');
  });
}
