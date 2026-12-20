import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import type { AddressInfo } from 'node:net';
import type { Build } from '../ui/types.js';
import { platform } from 'node:os';

const assets = new Map<string, [string, string]>([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/model.js', ['model.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/icon.svg', ['icon.svg', 'image/svg+xml']],
]);
const policy =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";

export async function startServer(builds: Build[], port: number) {
  const content = new Map(
    await Promise.all(
      [...assets].map(
        async ([route, [file, type]]) =>
          [
            route,
            {
              body: await readFile(fileURLToPath(new URL('../ui/' + file, import.meta.url))),
              type,
            },
          ] as const,
      ),
    ),
  );
  content.set('/api/builds', {
    body: Buffer.from(JSON.stringify(builds)),
    type: 'application/json; charset=utf-8',
  });
  const server = createServer((request, response) => {
    const address = server.address() as AddressInfo;
    const host = request.headers.host;
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Content-Security-Policy', policy);
    // Restrict access to the exact loopback origin, including DNS rebinding.
    if (
      host !== '127.0.0.1:' + address.port ||
      (request.headers.origin && request.headers.origin !== 'http://' + host) ||
      request.headers['sec-fetch-site'] === 'cross-site'
    ) {
      response.writeHead(403).end('Forbidden');
      return;
    }
    if (!['GET', 'HEAD'].includes(request.method ?? '')) {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const asset = content.get(request.url ?? '');
    if (!asset) {
      response.writeHead(404).end('Not found');
      return;
    }
    response.writeHead(200, { 'Content-Type': asset.type, 'Content-Length': asset.body.length });
    response.end(request.method === 'HEAD' ? undefined : asset.body);
  });
  await new Promise<void>((resolveListen, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolveListen);
  });
  return { server, url: 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/' };
}

export function openBrowser(url: string) {
  const system = platform();
  const [command, args]: [string, string[]] =
    system === 'darwin'
      ? ['open', [url]]
      : system === 'win32'
        ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
        : ['xdg-open', [url]];
  const child = spawn(command, args, { stdio: 'ignore', detached: true });
  child.on('error', () =>
    console.error('Browser could not be opened automatically. Open the URL above.'),
  );
  child.unref();
}
