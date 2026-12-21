import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { Build } from '../../domain/bundle.js';
import { buildIndex } from '../../application/build-index.js';
import type { AttachedTrace } from '../../domain/trace.js';

const assets = new Map<string, [string, string]>([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/icon.svg', ['icon.svg', 'image/svg+xml']],
]);
const policy =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";

export async function startServer(
  builds: readonly Build[],
  port: number,
  preferences: {
    readonly reference?: string | null;
    readonly compareReference?: boolean;
    readonly sourceRoot?: string | null;
    readonly defaultRoute?: string | null;
    readonly attachedTraces?: readonly AttachedTrace[];
  } = {},
) {
  const content = new Map(
    await Promise.all(
      [...assets].map(
        async ([route, [file, type]]) =>
          [
            route,
            {
              body: await readFile(fileURLToPath(new URL('../../../ui/' + file, import.meta.url))),
              type,
            },
          ] as const,
      ),
    ),
  );
  content.set('/api/build-index', {
    body: Buffer.from(JSON.stringify(buildIndex(builds))),
    type: 'application/json; charset=utf-8',
  });
  content.set('/api/preferences', {
    body: Buffer.from(JSON.stringify(preferences)),
    type: 'application/json; charset=utf-8',
  });
  const server = createServer((request, response) => {
    const address = server.address();
    const host = request.headers.host;
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Content-Security-Policy', policy);
    // Restrict access to the exact loopback origin, including DNS rebinding.
    if (
      !address ||
      typeof address === 'string' ||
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
    // Serialize graphs only when requested. Preserve the aggregate local API.
    const path = request.url ?? '';
    const match = /^\/api\/builds\/snapshot-(0|[1-9]\d*)$/.exec(path);
    const requestedBuild = match ? builds[Number(match[1])] : undefined;
    if (path === '/api/builds' || requestedBuild) {
      const body = Buffer.from(JSON.stringify(requestedBuild ?? builds));
      response.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': body.length,
      });
      response.end(request.method === 'HEAD' ? undefined : body);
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
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Could not determine the loopback address.');
  return { server, url: 'http://127.0.0.1:' + address.port + '/' };
}
