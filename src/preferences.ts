const themes = ['editorial', 'editorial-dark', 'solarized', 'nord', 'mocha', 'system'] as const;
const fonts = ['sans', 'serif', 'mono'] as const;
const widths = [680, 820, 980] as const;

export interface Preferences {
  theme: typeof themes[number];
  font: typeof fonts[number];
  width: typeof widths[number];
  size: number;
  line: number;
  sidebarOpen: boolean;
  sidebarWidth: number;
}

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'editorial', font: 'sans', width: 820, size: 14.5, line: 1.82,
  sidebarOpen: true, sidebarWidth: 240
};

const storageKey = 'md-terminator.appearance.v1';

function pick<T extends string | number>(options: readonly T[], value: unknown, fallback: T): T {
  return options.find(option => option === value) ?? fallback;
}
function numberInRange(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : fallback;
}
export function sanitizePreferences(value: unknown): Preferences {
  const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const d = DEFAULT_PREFERENCES;
  return {
    theme: pick(themes, v.theme, d.theme), font: pick(fonts, v.font, d.font), width: pick(widths, v.width, d.width),
    size: numberInRange(v.size, 10, 32, d.size), line: numberInRange(v.line, 1, 3, d.line),
    sidebarOpen: typeof v.sidebarOpen === 'boolean' ? v.sidebarOpen : d.sidebarOpen,
    sidebarWidth: numberInRange(v.sidebarWidth, 190, 360, d.sidebarWidth)
  };
}

interface AppearanceHost {
  macInitialPreferences?: unknown;
  webkit?: {messageHandlers?: {mac?: {postMessage: (message: unknown) => void}}};
}
export function readPreferences(): Preferences {
  try {
    const host = window as AppearanceHost;
    if (host.webkit?.messageHandlers?.mac) return sanitizePreferences(host.macInitialPreferences);
    return sanitizePreferences(JSON.parse(window.localStorage.getItem(storageKey) ?? '{}'));
  } catch {
    return {...DEFAULT_PREFERENCES};
  }
}
export function savePreferences(preferences: Preferences) {
  const values = sanitizePreferences(preferences);
  try {
    const bridge = (window as AppearanceHost).webkit?.messageHandlers?.mac;
    if (bridge) bridge.postMessage({op:'preferences', values});
    else window.localStorage.setItem(storageKey, JSON.stringify(values));
  } catch {
    // Private browsing and restricted file origins can disable local storage.
  }
}
