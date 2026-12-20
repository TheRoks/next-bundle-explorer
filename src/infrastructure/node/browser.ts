import { spawn } from 'node:child_process';
import { platform } from 'node:os';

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
