import { Transform, type TransformCallback } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';

const guidance =
  'To explore the analyze results interactively, run `next analyze` without `--output`.';

function rewrite(line: string): string {
  const plain = line
    .replaceAll(String.fromCharCode(27), '')
    .replace(/\[[0-9;]*m/g, '')
    .trim();
  return plain === guidance ? 'Open the saved results with next-bundle-explorer serve.' : line;
}

/** Replace only Next's known interactive guidance while preserving other output. */
export function analyzerOutput(): Transform {
  const decoder = new StringDecoder('utf8');
  let pending = '';
  return new Transform({
    transform(chunk: Buffer, _encoding, callback: TransformCallback) {
      pending += decoder.write(chunk);
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) this.push(rewrite(line) + '\n');
      // Avoid retaining unbounded output from a process that never emits a newline.
      if (pending.length > 65536) {
        this.push(pending);
        pending = '';
      }
      callback();
    },
    flush(callback: TransformCallback) {
      pending += decoder.end();
      if (pending) this.push(rewrite(pending));
      callback();
    },
  });
}
