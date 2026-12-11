import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const types = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.css', 'text/css; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'],
  ['.cypher', 'text/plain; charset=utf-8'], ['.wasm', 'application/wasm'], ['.rl', 'application/octet-stream'],
]);
const port = Number(process.env.PORT ?? 8000);
createServer(async (request, response) => {
  let path = new URL(request.url, 'http://localhost').pathname.replace(/^\/demo(?=\/|$)/, '');
  if (path === '/' || path === '') path = '/index.html';
  const type = types.get(path.slice(path.lastIndexOf('.')));
  if ((request.method !== 'GET' && request.method !== 'HEAD') || !type ||
      !/^\/(?:index\.html|(?:data|src|vendor)\/[a-z0-9/_\-.]+)$/i.test(path) || path.split('/').includes('..')) {
    response.writeHead(404).end('Not found');
    return;
  }
  try {
    const body = await readFile(new URL(`..${path}`, import.meta.url));
    response.writeHead(200, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch {
    response.writeHead(404).end('Not found');
  }
}).listen(port, '127.0.0.1', function () {
  console.log(`StepFree Switchboard: http://127.0.0.1:${this.address().port}/demo/`);
});
