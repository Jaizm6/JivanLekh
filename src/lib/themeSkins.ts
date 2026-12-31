import { resolveSystemBarColors, syncSystemBarsForTheme } from './systemBars';

export type SkinId =
  | 'warm-cream'
  | 'emerald-classic'
  | 'monochrome-red'
  | 'minimal'
  | 'funky-stitch'
  | 'cherry'
  | 'berry'
  | 'blue';

export type ThemeMode = 'light' | 'dark' | 'amoled';

export type HeadingFont = 'sans' | 'serif';

export type StitchLevel = 'off' | 'where-it-fits' | 'everywhere';

export const DEFAULT_SKIN_ID: SkinId = 'warm-cream';
export const DEFAULT_THEME_MODE: ThemeMode = 'light';
export const DEFAULT_STITCH_LEVEL: StitchLevel = 'where-it-fits';

export const SKIN_EXPORT_FORMAT = 'jivanlekh-skin-v1';

export interface SkinTokens {
  surface: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceCard: string;
  onSurface: string;
  heading: string;
  muted: string;
  outline: string;
  outlineVariant: string;
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  accent: string;
  onAccent: string;
  success: string;
  warning: string;
  danger: string;
}

/** Canonical mapping from SkinTokens keys to CSS custom property names (18 roles). */
export const TOKEN_TO_CSS_VAR: Record<keyof SkinTokens, string> = {
  surface: '--jl-surface',
  surfaceContainer: '--jl-surface-container',
  surfaceContainerHigh: '--jl-surface-container-high',
  surfaceCard: '--jl-surface-card',
  onSurface: '--jl-on-surface',
  heading: '--jl-heading',
  muted: '--jl-muted',
  outline: '--jl-outline',
  outlineVariant: '--jl-outline-variant',
  primary: '--jl-primary',
  onPrimary: '--jl-on-primary',
  primaryContainer: '--jl-primary-container',
  onPrimaryContainer: '--jl-on-primary-container',
  accent: '--jl-accent',
  onAccent: '--jl-on-accent',
  success: '--jl-success',
  warning: '--jl-warning',
  danger: '--jl-danger',
};

export const REQUIRED_TOKEN_CSS_VARS: string[] = Object.values(TOKEN_TO_CSS_VAR);

export interface SkinDefinition {
  id: SkinId;
  name: string;
  description: string;
  boldTitles?: boolean;
  defaultStitch: StitchLevel;
  modes: Record<ThemeMode, SkinTokens>;
}

export const THEME_SKINS: SkinDefinition[] = [
  {
    id: 'warm-cream',
    name: 'Warm Cream',
    description: 'Cream paper, white cards, espresso primary, peach & butter containers.',
    boldTitles: true,
    defaultStitch: 'where-it-fits',
    modes: {
      light: {
        surface: '#F6F4E5',
        surfaceContainer: '#EDE8D2',
        surfaceContainerHigh: '#E4DEC2',
        surfaceCard: '#FFFFFF',
        onSurface: '#1C1917',
        heading: '#17120E',
        muted: '#5B5146',
        outline: '#7A6F62',
        outlineVariant: '#D6CEB8',
        primary: '#5C3A21',
        onPrimary: '#FFFDF7',
        primaryContainer: '#FBE4C8',
        onPrimaryContainer: '#3B2311',
        accent: '#9A4D0B',
        onAccent: '#FFFDF7',
        success: '#166534',
        warning: '#8A4F04',
        danger: '#A61B1B',
      },
      dark: {
        surface: '#171310',
        surfaceContainer: '#221C17',
        surfaceContainerHigh: '#2D251E',
        surfaceCard: '#211B16',
        onSurface: '#F5EFE6',
        heading: '#FFFBF2',
        muted: '#C2B4A3',
        outline: '#8E7F6F',
        outlineVariant: '#3F342A',
        primary: '#E8B87D',
        onPrimary: '#24160A',
        primaryContainer: '#47301C',
        onPrimaryContainer: '#FBE6C9',
        accent: '#F5C469',
        onAccent: '#231804',
        success: '#6EE7B7',
        warning: '#FCD34D',
        danger: '#FCA5A5',
      },
      amoled: {
        surface: '#000000',
        surfaceContainer: '#0F0C09',
        surfaceContainerHigh: '#191410',
        surfaceCard: '#14100C',
        onSurface: '#F5EFE6',
        heading: '#FFFFFF',
        muted: '#C2B4A3',
        outline: '#8E7F6F',
        outlineVariant: '#332A22',
        primary: '#E8B87D',
        onPrimary: '#1F1206',
        primaryContainer: '#3D2715',
        onPrimaryContainer: '#FBE6C9',
        accent: '#F5C469',
        onAccent: '#211602',
        success: '#6EE7B7',
        warning: '#FCD34D',
        danger: '#FCA5A5',
      },
    },
  },
  {
    id: 'emerald-classic',
    name: 'Emerald Classic',
    description: 'Clean slate surfaces with signature emerald green accents.',
    defaultStitch: 'off',
    modes: {
      light: {
        surface: '#F1F5F9',
        surfaceContainer: '#E7EDF4',
        surfaceContainerHigh: '#DCE4EE',
        surfaceCard: '#FFFFFF',
        onSurface: '#0F172A',
        heading: '#09101F',
        muted: '#475569',
        outline: '#64748B',
        outlineVariant: '#CBD5E1',
        primary: '#047857',
        onPrimary: '#FFFFFF',
        primaryContainer: '#D1FAE5',
        onPrimaryContainer: '#064E3B',
        accent: '#0F766E',
        onAccent: '#FFFFFF',
        success: '#166534',
        warning: '#92400E',
        danger: '#B91C1C',
      },
      dark: {
        surface: '#0F172A',
        surfaceContainer: '#172033',
        surfaceContainerHigh: '#1F2B42',
        surfaceCard: '#162032',
        onSurface: '#E2E8F0',
        heading: '#F8FAFC',
        muted: '#9FB0C4',
        outline: '#73859E',
        outlineVariant: '#334155',
        primary: '#34D399',
        onPrimary: '#04281C',
        primaryContainer: '#064E3B',
        onPrimaryContainer: '#D1FAE5',
        accent: '#5EEAD4',
        onAccent: '#042F2E',
        success: '#6EE7B7',
        warning: '#FCD34D',
        danger: '#FCA5A5',
      },
      amoled: {
        surface: '#000000',
        surfaceContainer: '#0B1012',
        surfaceContainerHigh: '#141B1E',
        surfaceCard: '#0E1416',
        onSurface: '#E5ECF0',
        heading: '#FFFFFF',
        muted: '#A0B1B9',
        outline: '#6F828C',
        outlineVariant: '#253136',
        primary: '#34D399',
        onPrimary: '#04281C',
        primaryContainer: '#064E3B',
        onPrimaryContainer: '#D1FAE5',
        accent: '#5EEAD4',
        onAccent: '#042F2E',
        success: '#6EE7B7',
        warning: '#FCD34D',
        danger: '#FCA5A5',
      },
    },
  },
  {
    id: 'monochrome-red',
    name: 'Monochrome + Red',
    description: 'High-contrast grayscale workspace with one crisp signal-red accent.',
    defaultStitch: 'off',
    modes: {
      light: {
        surface: '#F4F4F5',
        surfaceContainer: '#E7E7EA',
        surfaceContainerHigh: '#DADADE',
        surfaceCard: '#FFFFFF',
        onSurface: '#18181B',
        heading: '#09090B',
        muted: '#52525B',
        outline: '#71717A',
        outlineVariant: '#D4D4D8',
        primary: '#B91C1C',
        onPrimary: '#FFFFFF',
        primaryContainer: '#FEE2E2',
        onPrimaryContainer: '#7F1D1D',
        accent: '#18181B',
        onAccent: '#FFFFFF',
        success: '#166534',
        warning: '#8A4F04',
        danger: '#B91C1C',
      },
      dark: {
        surface: '#111113',
        surfaceContainer: '#1B1B1F',
        surfaceContainerHigh: '#25252A',
        surfaceCard: '#19191D',
        onSurface: '#F4F4F5',
        heading: '#FFFFFF',
        muted: '#B4B4BC',
        outline: '#7C7C85',
        outlineVariant: '#323239',
        primary: '#F87171',
        onPrimary: '#2D0707',
        primaryContainer: '#4C1111',
        onPrimaryContainer: '#FEE2E2',
        accent: '#E4E4E7',
        onAccent: '#18181B',
        success: '#6EE7B7',
        warning: '#FCD34D',
        danger: '#FCA5A5',
      },
      amoled: {
        surface: '#000000',
        surfaceContainer: '#0E0E10',
        surfaceContainerHigh: '#18181B',
        surfaceCard: '#121214',
        onSurface: '#F4F4F5',
        heading: '#FFFFFF',
        muted: '#B4B4BC',
        outline: '#7C7C85',
        outlineVariant: '#2B2B30',
        primary: '#F87171',
        onPrimary: '#2D0707',
        primaryContainer: '#4C1111',
        onPrimaryContainer: '#FEE2E2',
        accent: '#E4E4E7',
        onAccent: '#111113',
        success: '#6EE7B7',
        warning: '#FCD34D',
        danger: '#FCA5A5',
      },
    },
  },
  {
    id: 'minimal',
    name: 'Minimal',
    description: 'Quiet paper-and-ink clarity with zero visual noise.',
    defaultStitch: 'off',
    modes: {
      light: {
        surface: '#FAFAFA',
        surfaceContainer: '#F0F0F2',
        surfaceContainerHigh: '#E4E4E7',
        surfaceCard: '#FFFFFF',
        onSurface: '#1F1F23',
        heading: '#111113',
        muted: '#595962',
        outline: '#767680',
        outlineVariant: '#DCDCE0',
        primary: '#27272A',
        onPrimary: '#FFFFFF',
        primaryContainer: '#E9E9EC',
        onPrimaryContainer: '#18181B',
        accent: '#3F3F46',
        onAccent: '#FFFFFF',
        success: '#166534',
        warning: '#8A4F04',
        danger: '#A61B1B',
      },
      dark: {
        surface: '#141416',
        surfaceContainer: '#1E1E22',
        surfaceContainerHigh: '#29292E',
        surfaceCard: '#1B1B1F',
        onSurface: '#ECECF0',
        heading: '#FFFFFF',
        muted: '#AEAEB7',
        outline: '#7D7D87',
        outlineVariant: '#34343B',
        primary: '#E4E4E7',
        onPrimary: '#141416',
        primaryContainer: '#333339',
        onPrimaryContainer: '#F4F4F5',
        accent: '#D4D4D8',
        onAccent: '#18181B',
        success: '#6EE7B7',
        warning: '#FCD34D',
        danger: '#FCA5A5',
      },
      amoled: {
        surface: '#000000',
        surfaceContainer: '#0D0D0F',
        surfaceContainerHigh: '#17171A',
        surfaceCard: '#111114',
        onSurface: '#ECECF0',
        heading: '#FFFFFF',
        muted: '#AEAEB7',
        outline: '#7D7D87',
        outlineVariant: '#2B2B31',
        primary: '#E4E4E7',
        onPrimary: '#111113',
        primaryContainer: '#2A2A30',
        onPrimaryContainer: '#F4F4F5',
        accent: '#D4D4D8',
        onAccent: '#111113',
        success: '#6EE7B7',
        warning: '#FCD34D',
        danger: '#FCA5A5',
      },
    },
  },
  {
    id: 'funky-stitch',
    name: 'Funky / Stitch',
    description: 'Studio zine energy: butter-cream paper, berry & cobalt patches, stitched seams.',
    boldTitles: true,
    defaultStitch: 'where-it-fits',
    modes: {
      light: {
        surface: '#FBF3E8',
        surfaceContainer: '#F4E5D2',
        surfaceContainerHigh: '#ECD5B8',
        surfaceCard: '#FFFFFF',
        onSurface: '#21152B',
        heading: '#1B0E26',
        muted: '#5D4866',
        outline: '#7D6387',
        outlineVariant: '#DBC8E2',
        primary: '#9D174D',
        onPrimary: '#FFFDF9',
        primaryContainer: '#FCE7F3',
        onPrimaryContainer: '#620D31',
        accent: '#1D4ED8',
        onAccent: '#FFFFFF',
        success: '#166534',
        warning: '#8A4F04',
        danger: '#B91C1C',
      },
      dark: {
        surface: '#16101F',
        surfaceContainer: '#21182E',
        surfaceContainerHigh: '#2E2240',
        surfaceCard: '#1E152B',
        onSurface: '#F5ECFB',
        heading: '#FFFFFF',
        muted: '#C8B5D8',
        outline: '#947BA8',
        outlineVariant: '#423059',
        primary: '#F9A8D4',
        onPrimary: '#2D071D',
        primaryContainer: '#56183A',
        onPrimaryContainer: '#FCE7F3',
        accent: '#93C5FD',
        onAccent: '#0B1D47',
        success: '#6EE7B7',
        warning: '#FCD34D',
        danger: '#FCA5A5',
      },
      amoled: {
        surface: '#000000',
        surfaceContainer: '#100A17',
        surfaceContainerHigh: '#1B1126',
        surfaceCard: '#140D1C',
        onSurface: '#F5ECFB',
        heading: '#FFFFFF',
        muted: '#C8B5D8',
        outline: '#947BA8',
        outlineVariant: '#36264A',
        primary: '#F9A8D4',
        onPrimary: '#280519',
        primaryContainer: '#4E1534',
        onPrimaryContainer: '#FCE7F3',
        accent: '#93C5FD',
        onAccent: '#0B1D47',
        success: '#6EE7B7',
        warning: '#FCD34D',
        danger: '#FCA5A5',
      },
    },
  },
  {
    id: 'cherry',
    name: 'Cherry',
    description: 'Warm cream paper paired with deep cherry red accents.',
    boldTitles: true,
    defaultStitch: 'off',
    modes: {
      light: {
        surface: '#FAF5EE',
        surfaceContainer: '#F2E7DC',
        surfaceContainerHigh: '#EADACB',
        surfaceCard: '#FFFFFF',
        onSurface: '#1E1415',
        heading: '#180D0E',
        muted: '#624C4E',
        outline: '#846B6D',
        outlineVariant: '#DFCFC8',
        primary: '#8E1B2D',
        onPrimary: '#FFFDFB',
        primaryContainer: '#F8DEE2',
        onPrimaryContainer: '#5B0D19',
        accent: '#7D2E20',
        onAccent: '#FFFDFB',
        success: '#166534',
        warning: '#8A4F04',
        danger: '#A61B1B',
      },
      dark: {
        surface: '#191012',
        surfaceContainer: '#25181B',
        surfaceContainerHigh: '#312024',
        surfaceCard: '#221619',
        onSurface: '#F8ECEE',
        heading: '#FFF8F9',
        muted: '#CCAEB3',
        outline: '#96757B',
        outlineVariant: '#462F34',
        primary: '#F59AA8',
        onPrimary: '#2E080F',
        primaryContainer: '#521823',
        onPrimaryContainer: '#FCE1E5',
        accent: '#F4BF98',
        onAccent: '#291305',
        success: '#6EE7B7',
        warning: '#FCD34D',
        danger: '#FCA5A5',
      },
      amoled: {
        surface: '#000000',
        surfaceContainer: '#10090B',
        surfaceContainerHigh: '#1A1013',
        surfaceCard: '#130B0D',
        onSurface: '#F8ECEE',
        heading: '#FFFFFF',
        muted: '#CCAEB3',
        outline: '#96757B',
        outlineVariant: '#3B262B',
        primary: '#F59AA8',
        onPrimary: '#26050B',
        primaryContainer: '#4A141E',
        onPrimaryContainer: '#FCE1E5',
        accent: '#F4BF98',
        onAccent: '#241004',
        success: '#6EE7B7',
        warning: '#FCD34D',
        danger: '#FCA5A5',
      },
    },
  },
  {
    id: 'berry',
    name: 'Berry',
    description: 'Soft blush pink surfaces with rich plum accents.',
    defaultStitch: 'off',
    modes: {
      light: {
        surface: '#FBF2F6',
        surfaceContainer: '#F3E3EB',
        surfaceContainerHigh: '#EAD3DF',
        surfaceCard: '#FFFFFF',
        onSurface: '#221420',
        heading: '#1A0C18',
        muted: '#63495E',
        outline: '#84687E',
        outlineVariant: '#DEC8D6',
        primary: '#731B5E',
        onPrimary: '#FFFDFE',
        primaryContainer: '#F5DCEB',
        onPrimaryContainer: '#4C0E3D',
        accent: '#9D2464',
        onAccent: '#FFFDFE',
        success: '#166534',
        warning: '#8A4F04',
        danger: '#A61B1B',
      },
      dark: {
        surface: '#180F18',
        surfaceContainer: '#241624',
        surfaceContainerHigh: '#301F30',
        surfaceCard: '#211421',
        onSurface: '#F8ECF6',
        heading: '#FFF7FE',
        muted: '#CCAFC8',
        outline: '#987594',
        outlineVariant: '#463046',
        primary: '#EBA0DC',
        onPrimary: '#2A0823',
        primaryContainer: '#4E1945',
        onPrimaryContainer: '#FBE1F5',
        accent: '#F5A6CA',
        onAccent: '#2E0819',
        success: '#6EE7B7',
        warning: '#FCD34D',
        danger: '#FCA5A5',
      },
      amoled: {
        surface: '#000000',
        surfaceContainer: '#100910',
        surfaceContainerHigh: '#1A101A',
        surfaceCard: '#140C14',
        onSurface: '#F8ECF6',
        heading: '#FFFFFF',
        muted: '#CCAFC8',
        outline: '#987594',
        outlineVariant: '#3A263A',
        primary: '#EBA0DC',
        onPrimary: '#24051D',
        primaryContainer: '#45143D',
        onPrimaryContainer: '#FBE1F5',
        accent: '#F5A6CA',
        onAccent: '#260514',
        success: '#6EE7B7',
        warning: '#FCD34D',
        danger: '#FCA5A5',
      },
    },
  },
  {
    id: 'blue',
    name: 'Blue',
    description: 'Airy soft blue canvas with crisp royal blue accents.',
    defaultStitch: 'off',
    modes: {
      light: {
        surface: '#F1F6FC',
        surfaceContainer: '#E3ECF7',
        surfaceContainerHigh: '#D5E2F2',
        surfaceCard: '#FFFFFF',
        onSurface: '#0F1A2E',
        heading: '#0A1224',
        muted: '#475A77',
        outline: '#617899',
        outlineVariant: '#C7D6EA',
        primary: '#1D4ED8',
        onPrimary: '#FFFFFF',
        primaryContainer: '#DBEAFE',
        onPrimaryContainer: '#172554',
        accent: '#0E4D92',
        onAccent: '#FFFFFF',
        success: '#166534',
        warning: '#8A4F04',
        danger: '#B91C1C',
      },
      dark: {
        surface: '#0D1524',
        surfaceContainer: '#152136',
        surfaceContainerHigh: '#1E2E4A',
        surfaceCard: '#131E33',
        onSurface: '#E6EFFC',
        heading: '#F8FBFF',
        muted: '#9FB5D6',
        outline: '#738CB3',
        outlineVariant: '#2D4061',
        primary: '#93C5FD',
        onPrimary: '#0B1D47',
        primaryContainer: '#1E3A73',
        onPrimaryContainer: '#DBEAFE',
        accent: '#7DD3FC',
        onAccent: '#062436',
        success: '#6EE7B7',
        warning: '#FCD34D',
        danger: '#FCA5A5',
      },
      amoled: {
        surface: '#000000',
        surfaceContainer: '#0A101B',
        surfaceContainerHigh: '#121B2D',
        surfaceCard: '#0D1422',
        onSurface: '#E6EFFC',
        heading: '#FFFFFF',
        muted: '#9FB5D6',
        outline: '#738CB3',
        outlineVariant: '#24334F',
        primary: '#93C5FD',
        onPrimary: '#09193D',
        primaryContainer: '#193266',
        onPrimaryContainer: '#DBEAFE',
        accent: '#7DD3FC',
        onAccent: '#051F2E',
        success: '#6EE7B7',
        warning: '#FCD34D',
        danger: '#FCA5A5',
      },
    },
  },
];

export const LEGACY_PRESET_TO_SKIN_MAP: Record<
  string,
  { skinId: SkinId; mode: ThemeMode }
> = {
  'warm-sepia': { skinId: 'warm-cream', mode: 'light' },
  'olive-paper': { skinId: 'warm-cream', mode: 'light' },
  'coral-rose': { skinId: 'warm-cream', mode: 'light' },
  'light-default': { skinId: 'emerald-classic', mode: 'light' },
  'soft-sage': { skinId: 'emerald-classic', mode: 'light' },
  'coastal-mist': { skinId: 'emerald-classic', mode: 'light' },
  'dark-default': { skinId: 'emerald-classic', mode: 'dark' },
  'forest-night': { skinId: 'emerald-classic', mode: 'dark' },
  'oled-olive': { skinId: 'emerald-classic', mode: 'amoled' },
  'oled-black': { skinId: 'monochrome-red', mode: 'amoled' },
  'midnight-blue': { skinId: 'minimal', mode: 'dark' },
  'periwinkle-sky': { skinId: 'minimal', mode: 'light' },
  'dusk-slate': { skinId: 'minimal', mode: 'dark' },
  'lavender-mist': { skinId: 'funky-stitch', mode: 'light' },
  'plum-night': { skinId: 'funky-stitch', mode: 'dark' },
};

const VALID_SKIN_IDS = new Set<SkinId>(THEME_SKINS.map((s) => s.id));
const VALID_MODES = new Set<ThemeMode>(['light', 'dark', 'amoled']);
const VALID_STITCH_LEVELS = new Set<StitchLevel>(['off', 'where-it-fits', 'everywhere']);

export function isValidSkinId(value: unknown): value is SkinId {
  return typeof value === 'string' && VALID_SKIN_IDS.has(value as SkinId);
}

export function isValidThemeMode(value: unknown): value is ThemeMode {
  return typeof value === 'string' && VALID_MODES.has(value as ThemeMode);
}

export function isValidStitchLevel(value: unknown): value is StitchLevel {
  return typeof value === 'string' && VALID_STITCH_LEVELS.has(value as StitchLevel);
}

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

/** Maps a legacy `themePresetId` (and optional `theme` field) to the nearest modern skin + mode. */
export function resolveSkinFromLegacyPresetId(
  presetId?: string,
  legacyTheme?: 'light' | 'dark'
): { skinId: SkinId; mode: ThemeMode } {
  if (presetId && LEGACY_PRESET_TO_SKIN_MAP[presetId]) {
    return LEGACY_PRESET_TO_SKIN_MAP[presetId];
  }
  if (presetId && isValidSkinId(presetId)) {
    return { skinId: presetId, mode: legacyTheme === 'dark' ? 'dark' : 'light' };
  }
  return {
    skinId: DEFAULT_SKIN_ID,
    mode: legacyTheme === 'dark' ? 'dark' : DEFAULT_THEME_MODE,
  };
}

/** Resolves effective skinId, mode, and stitchLevel from WorkspaceSettings safely and idempotently. */
export function resolveEffectiveThemeConfig(settings?: {
  theme?: 'light' | 'dark';
  themePresetId?: string;
  skinId?: SkinId;
  themeMode?: ThemeMode;
  headingFont?: HeadingFont;
  stitchLevel?: StitchLevel;
  customAccentColor?: string | null;
}): {
  skinId: SkinId;
  mode: ThemeMode;
  headingFont: HeadingFont;
  stitchLevel: StitchLevel;
  customAccentColor: string | null;
} {
  const migrated = resolveSkinFromLegacyPresetId(
    settings?.themePresetId,
    settings?.theme
  );
  const skinId = isValidSkinId(settings?.skinId) ? settings.skinId : migrated.skinId;
  const mode = isValidThemeMode(settings?.themeMode)
    ? settings.themeMode
    : migrated.mode;
  const headingFont: HeadingFont = settings?.headingFont === 'serif' ? 'serif' : 'sans';
  const stitchLevel = isValidStitchLevel(settings?.stitchLevel)
    ? settings.stitchLevel
    : DEFAULT_STITCH_LEVEL;
  const customAccentColor = isValidHexColor(settings?.customAccentColor)
    ? settings.customAccentColor.trim().toUpperCase()
    : null;
  return { skinId, mode, headingFont, stitchLevel, customAccentColor };
}

export function getSkinById(id?: string): SkinDefinition {
  return THEME_SKINS.find((s) => s.id === id) ?? THEME_SKINS[0];
}

export function getSkinTokens(skinId: SkinId, mode: ThemeMode): SkinTokens {
  return getSkinById(skinId).modes[mode];
}

/** Computes WCAG 2.1 relative luminance for a #RRGGBB hex color. */
export function relativeLuminance(hex: string): number {
  const cleaned = hex.trim().replace(/^#/, '');
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Computes WCAG 2.1 contrast ratio between two #RRGGBB hex colors. */
export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Picks an accessible foreground (#FFFFFF or #111111) for a custom accent hex color. */
export function pickAccessibleForeground(bgHex: string): string {
  const whiteRatio = contrastRatio('#FFFFFF', bgHex);
  const darkRatio = contrastRatio('#111111', bgHex);
  return whiteRatio >= darkRatio ? '#FFFFFF' : '#111111';
}

/** Applies data-skin, data-theme-mode, data-stitch, .dark class, and all 18 CSS role tokens to documentElement. */
export function applySkinToDocument(config: {
  skinId: SkinId;
  mode: ThemeMode;
  headingFont?: HeadingFont;
  stitchLevel: StitchLevel;
  customAccentColor?: string | null;
}): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const tokens = getSkinTokens(config.skinId, config.mode);
  const isDark = config.mode === 'dark' || config.mode === 'amoled';

  root.classList.toggle('dark', isDark);
  root.dataset.skin = config.skinId;
  root.dataset.themeMode = config.mode;
  root.dataset.headingFont = config.headingFont === 'serif' ? 'serif' : 'sans';
  root.dataset.stitch = config.stitchLevel;

  for (const [key, cssVar] of Object.entries(TOKEN_TO_CSS_VAR) as Array<
    [keyof SkinTokens, string]
  >) {
    root.style.setProperty(cssVar, tokens[key]);
  }

  // Optional user-chosen custom accent override
  if (isValidHexColor(config.customAccentColor)) {
    const accent = config.customAccentColor.trim().toUpperCase();
    const onAccent = pickAccessibleForeground(accent);
    root.style.setProperty('--jl-accent', accent);
    root.style.setProperty('--jl-on-accent', onAccent);
    root.style.setProperty('--jl-primary', accent);
    root.style.setProperty('--jl-on-primary', onAccent);
    root.style.setProperty('--jl-accent-fg', onAccent);
  } else {
    root.style.setProperty('--jl-accent-fg', tokens.onAccent);
  }

  // Backward-compatible legacy variable aliases
  root.style.setProperty('--jl-bg', tokens.surfaceCard);
  root.style.setProperty('--jl-bg-secondary', tokens.surface);
  root.style.setProperty('--jl-bg-selected', tokens.primaryContainer);
  root.style.setProperty('--jl-fg', tokens.onSurface);
  root.style.setProperty('--jl-fg-muted', tokens.muted);
  root.style.setProperty('--jl-border', tokens.outlineVariant);
  root.style.setProperty('--jl-hover', tokens.surfaceContainerHigh);

  syncSystemBarsForTheme(resolveSystemBarColors(tokens, config.mode));
}

export interface ExportedSkinConfig {
  format: typeof SKIN_EXPORT_FORMAT;
  version: 1;
  skinId: SkinId;
  themeMode: ThemeMode;
  headingFont?: HeadingFont;
  stitchLevel: StitchLevel;
  customAccentColor: string | null;
  exportedAt: string;
}

export function serializeSkinConfig(config: {
  skinId: SkinId;
  themeMode: ThemeMode;
  headingFont?: HeadingFont;
  stitchLevel: StitchLevel;
  customAccentColor?: string | null;
}): string {
  const payload: ExportedSkinConfig = {
    format: SKIN_EXPORT_FORMAT,
    version: 1,
    skinId: isValidSkinId(config.skinId) ? config.skinId : DEFAULT_SKIN_ID,
    themeMode: isValidThemeMode(config.themeMode)
      ? config.themeMode
      : DEFAULT_THEME_MODE,
    ...(config.headingFont === 'serif' || config.headingFont === 'sans'
      ? { headingFont: config.headingFont }
      : {}),
    stitchLevel: isValidStitchLevel(config.stitchLevel)
      ? config.stitchLevel
      : DEFAULT_STITCH_LEVEL,
    customAccentColor: isValidHexColor(config.customAccentColor)
      ? config.customAccentColor.trim().toUpperCase()
      : null,
    exportedAt: new Date().toISOString(),
  };
  return JSON.stringify(payload, null, 2);
}

export function parseExportedSkinJson(
  rawJson: string
):
  | { ok: true; config: ExportedSkinConfig }
  | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    return {
      ok: false,
      error: `Invalid JSON: ${err instanceof Error ? err.message : 'parse error'}`,
    };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Skin file must be a JSON object.' };
  }
  const rec = parsed as Record<string, unknown>;
  if (rec.format !== SKIN_EXPORT_FORMAT) {
    return {
      ok: false,
      error: `Unsupported skin format (expected "${SKIN_EXPORT_FORMAT}").`,
    };
  }
  if (!isValidSkinId(rec.skinId)) {
    return { ok: false, error: `Unknown skinId "${String(rec.skinId ?? '')}".` };
  }
  if (!isValidThemeMode(rec.themeMode)) {
    return { ok: false, error: `Unknown themeMode "${String(rec.themeMode ?? '')}".` };
  }
  if (!isValidStitchLevel(rec.stitchLevel)) {
    return {
      ok: false,
      error: `Unknown stitchLevel "${String(rec.stitchLevel ?? '')}".`,
    };
  }
  if (
    rec.customAccentColor !== null &&
    rec.customAccentColor !== undefined &&
    !isValidHexColor(rec.customAccentColor)
  ) {
    return {
      ok: false,
      error: `Invalid customAccentColor "${String(rec.customAccentColor)}" (expected #RRGGBB).`,
    };
  }
  return {
    ok: true,
    config: {
      format: SKIN_EXPORT_FORMAT,
      version: 1,
      skinId: rec.skinId,
      themeMode: rec.themeMode,
      ...(rec.headingFont === 'serif' || rec.headingFont === 'sans'
        ? { headingFont: rec.headingFont }
        : {}),
      stitchLevel: rec.stitchLevel,
      customAccentColor:
        typeof rec.customAccentColor === 'string'
          ? rec.customAccentColor.trim().toUpperCase()
          : null,
      exportedAt:
        typeof rec.exportedAt === 'string'
          ? rec.exportedAt
          : new Date().toISOString(),
    },
  };
}
