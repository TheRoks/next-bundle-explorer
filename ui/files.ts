export const bytesLimit = 180 * 1024 * 1024;
export async function readFile(file: File) {
  if (file.size > bytesLimit) throw Error('Use an export smaller than 180 MiB.');
  const header = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  if (header[0] === 31 && header[1] === 139) {
    if (!globalThis.DecompressionStream)
      throw Error(
        'This browser cannot decompress gzip. Decompress the file locally and import its JSONL.',
      );
    const reader = file.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const decoder = new TextDecoder();
    const parts = [];
    let length = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > bytesLimit)
          throw Error('The decompressed export exceeds 180 MiB. Try exporting a single route.');
        parts.push(decoder.decode(value, { stream: true }));
      }
      return parts.join('') + decoder.decode();
    } finally {
      await reader.cancel().catch(() => {});
    }
  }
  return file.text();
}
