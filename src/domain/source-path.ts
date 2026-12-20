export interface SourceLocation {
  readonly path: string;
  readonly editorUrl: string;
}

/** Map analyzer project paths into a configured source root without allowing traversal. */
export function sourceLocation(root: string | null, source: string): SourceLocation | null {
  if (!root || /[\0\r\n]/.test(root + source)) return null;
  const base = root.replaceAll('\\', '/').replace(/\/+$/, '');
  if (!/^(?:\/[^/]|[A-Za-z]:\/)/.test(base + '/')) return null;
  const relative = source
    .replaceAll('\\', '/')
    .replace(/^\[project\]\//, '')
    .replace(/^\.\//, '');
  if (
    !relative ||
    relative.startsWith('/') ||
    /^[A-Za-z]:/.test(relative) ||
    relative.startsWith('[')
  )
    return null;
  const parts = relative.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..' || /[:?#]/.test(part)))
    return null;
  const path = base + '/' + parts.join('/');
  const encoded = path
    .split('/')
    .map((part, index) =>
      index === 0 && /^[A-Za-z]:$/.test(part) ? part : encodeURIComponent(part),
    )
    .join('/');
  return { path, editorUrl: 'vscode://file' + (encoded.startsWith('/') ? '' : '/') + encoded };
}
