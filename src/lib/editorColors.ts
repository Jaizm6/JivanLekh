export type EditorColorId =
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'blue'
  | 'pink'
  | 'purple'
  | 'gray'
  | 'brown';

export interface EditorColorOption {
  id: EditorColorId;
  label: string;
  source: 'core' | 'extended';
  /** Shortcut digit (1–8 core order; 9 = Brown) */
  shortcutDigit: '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
  /** Swatch & icon preview color for text color mode */
  textSwatch: string;
  /** Swatch & icon preview color for highlight mode */
  highlightSwatch: string;
}

/**
 * Curated editor color palette with zero duplicate/similar hues:
 * - 8 core colors (Red, Orange, Yellow, Green, Blue, Pink, Purple, Gray)
 * - Distinct Brown (#976D57 / #F3E7E1)
 */
export const EDITOR_COLORS: EditorColorOption[] = [
  {
    id: 'red',
    label: 'Red',
    source: 'core',
    shortcutDigit: '1',
    textSwatch: '#e03e3e',
    highlightSwatch: '#fecaca',
  },
  {
    id: 'orange',
    label: 'Orange',
    source: 'core',
    shortcutDigit: '2',
    textSwatch: '#e67e22',
    highlightSwatch: '#fed7aa',
  },
  {
    id: 'yellow',
    label: 'Yellow',
    source: 'core',
    shortcutDigit: '3',
    textSwatch: '#ca8a04',
    highlightSwatch: '#fef08a',
  },
  {
    id: 'green',
    label: 'Green',
    source: 'core',
    shortcutDigit: '4',
    textSwatch: '#16a34a',
    highlightSwatch: '#bbf7d0',
  },
  {
    id: 'blue',
    label: 'Blue',
    source: 'core',
    shortcutDigit: '5',
    textSwatch: '#2563eb',
    highlightSwatch: '#bfdbfe',
  },
  {
    id: 'purple',
    label: 'Purple',
    source: 'core',
    shortcutDigit: '7',
    textSwatch: '#7c3aed',
    highlightSwatch: '#ddd6fe',
  },
  {
    id: 'pink',
    label: 'Pink',
    source: 'core',
    shortcutDigit: '6',
    textSwatch: '#db2777',
    highlightSwatch: '#fbcfe8',
  },
  {
    id: 'gray',
    label: 'Gray',
    source: 'core',
    shortcutDigit: '8',
    textSwatch: '#64748b',
    highlightSwatch: '#e2e8f0',
  },
  {
    id: 'brown',
    label: 'Brown',
    source: 'extended',
    shortcutDigit: '9',
    textSwatch: '#976d57',
    highlightSwatch: '#ead7cd',
  },
];

const VALID_COLOR_IDS = new Set<string>(EDITOR_COLORS.map((c) => c.id));

export function parseSafeEditorColorId(
  raw: string | null | undefined
): EditorColorId | null {
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  if (VALID_COLOR_IDS.has(normalized)) {
    return normalized as EditorColorId;
  }
  return null;
}

export function getEditorColorOption(
  id: EditorColorId | null | undefined
): EditorColorOption | null {
  if (!id) return null;
  return EDITOR_COLORS.find((c) => c.id === id) ?? null;
}

/** Maps shortcut digit ('1'..'9') to the corresponding EditorColorId. */
export function getColorByShortcutDigit(digit: string): EditorColorId | null {
  const match = EDITOR_COLORS.find((c) => c.shortcutDigit === digit);
  return match ? match.id : null;
}
