import type { AppLogoId } from '../types/jivanlekh';

export interface AppLogoOption {
  id: AppLogoId;
  name: string;
  src: string;
  accent: string;
  isDefault?: boolean;
}

export const DEFAULT_APP_LOGO_ID: AppLogoId = 'orange-cream';

export function resolvePublicAssetUrl(assetPath: string): string {
  const clean = assetPath.replace(/^\/+/, '');
  if (typeof window !== 'undefined' && window.location?.protocol === 'file:') {
    return `./${clean}`;
  }
  const base =
    (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
  return `${base.endsWith('/') ? base : `${base}/`}${clean}`;
}

export const APP_LOGO_OPTIONS: AppLogoOption[] = [
  {
    id: 'orange-cream',
    name: 'Orange Cream',
    src: resolvePublicAssetUrl('assets/aistudio/JivanLekh-Orange-Cream_27525b69.png'),
    accent: '#f27f29',
    isDefault: true,
  },
  {
    id: 'dark-mode',
    name: 'Dark Mode',
    src: resolvePublicAssetUrl('assets/aistudio/JivanLekh-Dark-Mode_75434e22.png'),
    accent: '#f27f29',
  },
  {
    id: 'emerald-green',
    name: 'Emerald Green',
    src: resolvePublicAssetUrl('assets/aistudio/JivanLekh-Emerald-Green_50a5cb87.png'),
    accent: '#059669',
  },
  {
    id: 'ocean-teal',
    name: 'Ocean Teal',
    src: resolvePublicAssetUrl('assets/aistudio/JivanLekh-Ocean-Teal_ed25e335.png'),
    accent: '#0d9488',
  },
  {
    id: 'royal-blue',
    name: 'Royal Blue',
    src: resolvePublicAssetUrl('assets/aistudio/JivanLekh-Royal-Blue_b59ee044.png'),
    accent: '#2563eb',
  },
  {
    id: 'ruby-crimson',
    name: 'Ruby Crimson',
    src: resolvePublicAssetUrl('assets/aistudio/JivanLekh-Ruby-Crimson_83801742.png'),
    accent: '#e11d48',
  },
];

export function getAppLogoOption(id?: string): AppLogoOption {
  const matched =
    APP_LOGO_OPTIONS.find((logo) => logo.id === id) ?? APP_LOGO_OPTIONS[0];
  return {
    ...matched,
    src: resolvePublicAssetUrl(matched.src),
  };
}

export function applyAppLogoFavicon(logoId?: string): void {
  if (typeof document === 'undefined') return;
  const option = getAppLogoOption(logoId);

  const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (iconLink) {
    iconLink.type = 'image/png';
    iconLink.href = option.src;
  }

  const appleLink = document.querySelector<HTMLLinkElement>(
    'link[rel="apple-touch-icon"]'
  );
  if (appleLink) {
    appleLink.href = option.src;
  }
}
