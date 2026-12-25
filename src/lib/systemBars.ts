export interface SystemBarColors {
  headerColor: string;
  navColor: string;
  isDark: boolean;
}

export interface SafeAreaInsetsPx {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}

export interface NativeSystemBarsBridge {
  setStyle?: (headerHex: string, isDark: boolean, navHex: string) => void;
}

declare global {
  interface Window {
    JivanLekhSystemBars?: NativeSystemBarsBridge;
  }
}

export const SAFE_AREA_CSS_VARS = {
  top: '--jl-safe-top',
  bottom: '--jl-safe-bottom',
  left: '--jl-safe-left',
  right: '--jl-safe-right',
} as const;

export const DEFAULT_SAFE_AREA_FALLBACK_EXPRESSIONS: Record<
  (typeof SAFE_AREA_CSS_VARS)[keyof typeof SAFE_AREA_CSS_VARS],
  string
> = {
  '--jl-safe-top': 'max(env(safe-area-inset-top, 0px), var(--safe-area-inset-top, 0px))',
  '--jl-safe-bottom': 'max(env(safe-area-inset-bottom, 0px), var(--safe-area-inset-bottom, 0px))',
  '--jl-safe-left': 'max(env(safe-area-inset-left, 0px), var(--safe-area-inset-left, 0px))',
  '--jl-safe-right': 'max(env(safe-area-inset-right, 0px), var(--safe-area-inset-right, 0px))',
};

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function normalizeHex(value: string, fallback: string): string {
  const trimmed = value.trim();
  return HEX_RE.test(trimmed) ? trimmed.toUpperCase() : fallback;
}

function clampInsetPx(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.round(value);
}

/**
 * Computes canonical CSS custom property values for safe-area insets.
 * Uses `max(env(...), var(...))` when no explicit numeric override is provided.
 */
export function computeSafeAreaCssVars(
  overrides?: SafeAreaInsetsPx
): Record<string, string> {
  const out: Record<string, string> = {};
  (Object.keys(SAFE_AREA_CSS_VARS) as Array<keyof typeof SAFE_AREA_CSS_VARS>).forEach(
    (side) => {
      const cssVar = SAFE_AREA_CSS_VARS[side];
      const val = overrides?.[side];
      out[cssVar] =
        typeof val === 'number'
          ? `${clampInsetPx(val)}px`
          : DEFAULT_SAFE_AREA_FALLBACK_EXPRESSIONS[cssVar];
    }
  );
  return out;
}

/** Applies safe-area CSS custom properties to the target document root element. */
export function applySafeAreaCssVars(
  overrides?: SafeAreaInsetsPx,
  doc: Document | undefined = typeof document !== 'undefined' ? document : undefined
): Record<string, string> {
  const vars = computeSafeAreaCssVars(overrides);
  if (!doc) return vars;
  const root = doc.documentElement;
  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value);
  }
  return vars;
}

/** Resolves status-bar (header) and navigation-bar colors from active skin tokens. */
export function resolveSystemBarColors(
  tokens: { surfaceContainer: string; surfaceCard: string },
  mode: 'light' | 'dark' | 'amoled'
): SystemBarColors {
  const isDark = mode === 'dark' || mode === 'amoled';
  return {
    headerColor: normalizeHex(tokens.surfaceContainer, isDark ? '#221C17' : '#EDE8D2'),
    navColor: normalizeHex(tokens.surfaceCard, isDark ? '#211B16' : '#FFFFFF'),
    isDark,
  };
}

/** Updates `<meta name="theme-color">` and iOS status bar style meta for PWA/browser chrome. */
export function updateThemeColorMeta(
  headerColor: string,
  isDark: boolean,
  doc: Document | undefined = typeof document !== 'undefined' ? document : undefined
): string {
  const normalized = normalizeHex(headerColor, isDark ? '#221C17' : '#EDE8D2');
  if (!doc) return normalized;

  let themeMeta = doc.querySelector('meta[name="theme-color"]') as HTMLMetaElement | null;
  if (!themeMeta) {
    themeMeta = doc.createElement('meta');
    themeMeta.setAttribute('name', 'theme-color');
    doc.head?.appendChild(themeMeta);
  }
  themeMeta.setAttribute('content', normalized);

  const iosMeta = doc.querySelector(
    'meta[name="apple-mobile-web-app-status-bar-style"]'
  ) as HTMLMetaElement | null;
  if (iosMeta) {
    iosMeta.setAttribute('content', isDark ? 'black' : 'default');
  }
  return normalized;
}

/** Synchronizes PWA theme-color meta and Android native system bar bridge with the active skin. */
export function syncSystemBarsForTheme(
  colors: SystemBarColors,
  env?: { doc?: Document; win?: Window }
): SystemBarColors {
  const doc = env?.doc ?? (typeof document !== 'undefined' ? document : undefined);
  const win = env?.win ?? (typeof window !== 'undefined' ? window : undefined);
  const headerColor = normalizeHex(colors.headerColor, colors.isDark ? '#221C17' : '#EDE8D2');
  const navColor = normalizeHex(colors.navColor, colors.isDark ? '#211B16' : '#FFFFFF');

  updateThemeColorMeta(headerColor, colors.isDark, doc);

  const bridge = win?.JivanLekhSystemBars;
  if (bridge && typeof bridge.setStyle === 'function') {
    bridge.setStyle(headerColor, colors.isDark, navColor);
  }

  return { headerColor, navColor, isDark: colors.isDark };
}

/** Subscribes to OS `prefers-color-scheme: dark` changes and returns an unsubscribe callback. */
export function watchSystemThemeChanges(
  onChange: (prefersDark: boolean) => void,
  win: Window | undefined = typeof window !== 'undefined' ? window : undefined
): () => void {
  if (!win || typeof win.matchMedia !== 'function') {
    return () => {};
  }
  const mql = win.matchMedia('(prefers-color-scheme: dark)');
  const handler = (event: MediaQueryListEvent) => {
    onChange(event.matches);
  };
  if (typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', handler);
    return () => mql.removeEventListener('change', handler);
  }
  if (typeof mql.addListener === 'function') {
    mql.addListener(handler);
    return () => mql.removeListener(handler);
  }
  return () => {};
}
