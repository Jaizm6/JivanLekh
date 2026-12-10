export interface ThemePalette {
  id: string;
  name: string;
  description: string;
  colorScheme: 'light' | 'dark';
  accent: string;
  accentForeground: string;
  background: string;
  secondaryBackground: string;
  selectedBackground: string;
  paragraph: string;
  secondaryParagraph: string;
  heading: string;
  border: string;
  hover: string;
}

export const BUILT_IN_LIGHT_THEMES: ThemePalette[] = [
  {
    id: 'light-default',
    name: 'Default Light',
    description: 'Clean high-contrast neutral workspace.',
    colorScheme: 'light',
    accent: '#059669',
    accentForeground: '#ffffff',
    background: '#ffffff',
    secondaryBackground: '#f8fafc',
    selectedBackground: '#ecfdf5',
    paragraph: '#1e293b',
    secondaryParagraph: '#64748b',
    heading: '#0f172a',
    border: '#e2e8f0',
    hover: '#f1f5f9',
  },
  {
    id: 'warm-sepia',
    name: 'Warm Sepia',
    description: 'A warm, eye-friendly light palette.',
    colorScheme: 'light',
    accent: '#9a693d',
    accentForeground: '#ffffff',
    background: '#fbf8f2',
    secondaryBackground: '#f5f1e9',
    selectedBackground: '#f0e9dc',
    paragraph: '#2e2824',
    secondaryParagraph: '#756b60',
    heading: '#302820',
    border: '#e9e0d3',
    hover: '#f0e9dc',
  },
  {
    id: 'soft-sage',
    name: 'Soft Sage',
    description: 'A calm light palette with gentle green accents.',
    colorScheme: 'light',
    accent: '#52745e',
    accentForeground: '#ffffff',
    background: '#f7faf6',
    secondaryBackground: '#edf3ed',
    selectedBackground: '#e3eee4',
    paragraph: '#26342a',
    secondaryParagraph: '#68776b',
    heading: '#26382c',
    border: '#dce7dc',
    hover: '#eaf2ea',
  },
  {
    id: 'lavender-mist',
    name: 'Lavender Mist',
    description: 'A soft lavender palette with a quiet, cool surface.',
    colorScheme: 'light',
    accent: '#7453A6',
    accentForeground: '#ffffff',
    background: '#FAF8FC',
    secondaryBackground: '#F1EDF7',
    selectedBackground: '#E9E0F4',
    paragraph: '#302A38',
    secondaryParagraph: '#756B82',
    heading: '#332940',
    border: '#E4DCEC',
    hover: '#EEE8F5',
  },
  {
    id: 'coastal-mist',
    name: 'Coastal Mist',
    description: 'A fresh, low-glare palette with muted teal accents.',
    colorScheme: 'light',
    accent: '#2F737A',
    accentForeground: '#ffffff',
    background: '#F5FAFA',
    secondaryBackground: '#EAF3F3',
    selectedBackground: '#DDEDEE',
    paragraph: '#263438',
    secondaryParagraph: '#64777A',
    heading: '#22363A',
    border: '#D8E5E6',
    hover: '#E8F1F2',
  },
  {
    id: 'olive-paper',
    name: 'Olive Paper',
    description: 'Warm cream paper with expressive botanical olive accents.',
    colorScheme: 'light',
    accent: '#4E562F',
    accentForeground: '#FAF8F2',
    background: '#FAF8F2',
    secondaryBackground: '#F3EFE4',
    selectedBackground: '#E7ECC4',
    paragraph: '#262B19',
    secondaryParagraph: '#697055',
    heading: '#282C1B',
    border: '#E1DFCE',
    hover: '#ECEBD9',
  },
  {
    id: 'periwinkle-sky',
    name: 'Periwinkle Sky',
    description: 'Soft sky-tinted paper with calm indigo-blue highlights.',
    colorScheme: 'light',
    accent: '#2B4A8A',
    accentForeground: '#FFFFFF',
    background: '#F2F5FB',
    secondaryBackground: '#E6EEF8',
    selectedBackground: '#D7E5FC',
    paragraph: '#162444',
    secondaryParagraph: '#5C6F92',
    heading: '#14254A',
    border: '#D5E0F0',
    hover: '#E2EBF8',
  },
  {
    id: 'coral-rose',
    name: 'Coral Rose',
    description: 'Warm blush-cream canvas with refined roseberry accents.',
    colorScheme: 'light',
    accent: '#8B3D4C',
    accentForeground: '#FAF0F2',
    background: '#FAF1F3',
    secondaryBackground: '#F4E5E9',
    selectedBackground: '#F4D4DC',
    paragraph: '#3F1A24',
    secondaryParagraph: '#875462',
    heading: '#421A25',
    border: '#EAD6DC',
    hover: '#F2E0E5',
  },
];

export const BUILT_IN_DARK_THEMES: ThemePalette[] = [
  {
    id: 'dark-default',
    name: 'Default Dark',
    description: 'Crisp dark slate workspace.',
    colorScheme: 'dark',
    accent: '#10b981',
    accentForeground: '#052e16',
    background: '#0f172a',
    secondaryBackground: '#1e293b',
    selectedBackground: '#1e3a32',
    paragraph: '#e2e8f0',
    secondaryParagraph: '#94a3b8',
    heading: '#f8fafc',
    border: '#334155',
    hover: '#1e293b',
  },
  {
    id: 'midnight-blue',
    name: 'Midnight Blue',
    description: 'A deep dark palette with cool blue accents.',
    colorScheme: 'dark',
    accent: '#78a9e6',
    accentForeground: '#152238',
    background: '#151c28',
    secondaryBackground: '#1c2635',
    selectedBackground: '#26364b',
    paragraph: '#d7e0ec',
    secondaryParagraph: '#9aa9bc',
    heading: '#edf3fb',
    border: '#303d50',
    hover: '#243247',
  },
  {
    id: 'forest-night',
    name: 'Forest Night',
    description: 'A restful dark palette with muted forest accents.',
    colorScheme: 'dark',
    accent: '#85b78d',
    accentForeground: '#17251b',
    background: '#171f1b',
    secondaryBackground: '#202b24',
    selectedBackground: '#2b3b30',
    paragraph: '#d9e4dc',
    secondaryParagraph: '#a0b0a4',
    heading: '#edf5ef',
    border: '#34443a',
    hover: '#28382d',
  },
  {
    id: 'dusk-slate',
    name: 'Dusk Slate',
    description: 'A gentle charcoal palette with muted violet highlights.',
    colorScheme: 'dark',
    accent: '#A9A7F5',
    accentForeground: '#1C1B27',
    background: '#1C1B27',
    secondaryBackground: '#252433',
    selectedBackground: '#333148',
    paragraph: '#E3E1F0',
    secondaryParagraph: '#B1AEC8',
    heading: '#F2F0FC',
    border: '#3B394D',
    hover: '#302E43',
  },
  {
    id: 'plum-night',
    name: 'Plum Night',
    description: 'A warm dark palette with restrained plum accents.',
    colorScheme: 'dark',
    accent: '#D7A2C7',
    accentForeground: '#241B23',
    background: '#241B23',
    secondaryBackground: '#30242F',
    selectedBackground: '#443347',
    paragraph: '#EBDDE8',
    secondaryParagraph: '#C2ADBE',
    heading: '#F6EAF3',
    border: '#493A46',
    hover: '#3B2D3A',
  },
  {
    id: 'oled-olive',
    name: 'OLED Dark Olive',
    description: 'Deep OLED charcoal-black with soft botanical sage accents.',
    colorScheme: 'dark',
    accent: '#C5D48A',
    accentForeground: '#14190A',
    background: '#070907',
    secondaryBackground: '#10140E',
    selectedBackground: '#20291B',
    paragraph: '#EFF3EA',
    secondaryParagraph: '#96A38E',
    heading: '#F7FAF3',
    border: '#252E21',
    hover: '#181E15',
  },
  {
    id: 'oled-black',
    name: 'OLED Pure Black',
    description: 'True pitch-black OLED surface with crisp warm-amber accents.',
    colorScheme: 'dark',
    accent: '#F59E0B',
    accentForeground: '#1C1102',
    background: '#000000',
    secondaryBackground: '#0A0B0E',
    selectedBackground: '#1C1914',
    paragraph: '#F1F5F9',
    secondaryParagraph: '#94A3B8',
    heading: '#FFFFFF',
    border: '#1E2229',
    hover: '#13161C',
  },
];

export const ALL_THEME_PALETTES: ThemePalette[] = [
  ...BUILT_IN_LIGHT_THEMES,
  ...BUILT_IN_DARK_THEMES,
];

export function getThemePaletteById(id?: string): ThemePalette {
  return (
    ALL_THEME_PALETTES.find((t) => t.id === id) ??
    BUILT_IN_LIGHT_THEMES[1] // Warm Sepia default matching JivanLekh-Next
  );
}

export function applyThemePaletteToDocument(palette: ThemePalette): void {
  const root = document.documentElement;
  root.classList.toggle('dark', palette.colorScheme === 'dark');
  root.dataset.jlTheme = palette.id;
  root.style.setProperty('--jl-accent', palette.accent);
  root.style.setProperty('--jl-accent-fg', palette.accentForeground);
  root.style.setProperty('--jl-bg', palette.background);
  root.style.setProperty('--jl-bg-secondary', palette.secondaryBackground);
  root.style.setProperty('--jl-bg-selected', palette.selectedBackground);
  root.style.setProperty('--jl-fg', palette.paragraph);
  root.style.setProperty('--jl-fg-muted', palette.secondaryParagraph);
  root.style.setProperty('--jl-heading', palette.heading);
  root.style.setProperty('--jl-border', palette.border);
  root.style.setProperty('--jl-hover', palette.hover);
}
