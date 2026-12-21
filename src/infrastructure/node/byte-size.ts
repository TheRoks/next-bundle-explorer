/** Parse explicit decimal or binary byte units. Bare integers remain bytes. */
export function parseByteSize(input: string): number {
  const match = /^(\d+)(?:\.(\d+))?\s*(b|kb|kib|mb|mib|gb|gib)?$/i.exec(input.trim());
  if (!match) throw new Error('Use bytes or a size such as 10kb or 10KiB.');
  const units: Readonly<Record<string, number>> = {
    b: 1,
    kb: 1000,
    kib: 1024,
    mb: 1000000,
    mib: 1048576,
    gb: 1000000000,
    gib: 1073741824,
  };
  if (match[2] && !match[3]) throw new Error('Fractional sizes require an explicit unit.');
  const bytes =
    Number(match[1] + (match[2] ? '.' + match[2] : '')) *
    (units[match[3]?.toLowerCase() ?? 'b'] ?? 1);
  if (!Number.isSafeInteger(bytes) || bytes < 0)
    throw new Error('Size must resolve to a nonnegative safe integer in bytes.');
  return bytes;
}
