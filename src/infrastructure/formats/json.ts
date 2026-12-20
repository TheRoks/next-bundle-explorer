export type JsonRecord = Record<string, unknown>;
export function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function record(value: unknown): JsonRecord {
  return isRecord(value) ? value : {};
}
export function array(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}
export function strings(value: unknown): string[] {
  return array(value).filter((item): item is string => typeof item === 'string');
}
export function string(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}
export function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}
export function bytes(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}
export function boolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}
export function requiredString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length === 0)
    throw new Error('Invalid analyzer record: expected ' + field);
  return value;
}
export function parseJson(text: string): unknown {
  return JSON.parse(text);
}
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
