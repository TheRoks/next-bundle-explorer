import { FILTERS, SORTS, choice, type State } from '../src/application/explorer.js';
import { METRICS, SCOPES } from '../src/domain/bundle.js';
import { isRecord } from '../src/infrastructure/formats/json.js';

export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];
export interface ViewPreferences {
  readonly theme: Theme;
  readonly view: Pick<State, 'metric' | 'scope' | 'filter' | 'sort' | 'search'>;
  readonly routeSearch: string;
  readonly sourceSearch: string;
  readonly category: string;
}

const key = 'next-bundle-explorer.preferences.v1';

export function loadPreferences(): Partial<ViewPreferences> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || !isRecord(data.view)) return {};
    const view = data.view;
    const metric = choice(METRICS, typeof view.metric === 'string' ? view.metric : undefined);
    const scope = choice(SCOPES, typeof view.scope === 'string' ? view.scope : undefined);
    const filter = choice(FILTERS, typeof view.filter === 'string' ? view.filter : undefined);
    const sort = choice(SORTS, typeof view.sort === 'string' ? view.sort : undefined);
    const theme = choice(THEMES, typeof data.theme === 'string' ? data.theme : undefined);
    return {
      ...(theme ? { theme } : {}),
      ...(metric && scope && filter && sort
        ? {
            view: {
              metric,
              scope,
              filter,
              sort,
              search: typeof view.search === 'string' ? view.search : '',
            },
          }
        : {}),
      ...(typeof data.routeSearch === 'string' ? { routeSearch: data.routeSearch } : {}),
      ...(typeof data.sourceSearch === 'string' ? { sourceSearch: data.sourceSearch } : {}),
      ...(typeof data.category === 'string' ? { category: data.category } : {}),
    };
  } catch {
    return {};
  }
}

export function savePreferences(preferences: ViewPreferences): void {
  try {
    localStorage.setItem(key, JSON.stringify(preferences));
  } catch {
    // Browsers can disable storage. The current session remains usable.
  }
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme =
    theme === 'system'
      ? matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : theme;
}
