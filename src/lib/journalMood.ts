import type { JournalMoodId } from '../types/jivanlekh';

export interface JournalMoodSpec {
  id: JournalMoodId;
  label: string;
  color: string;
  /** Inner SVG paths for a crisp 20x20 stroke-based minimal mood face. */
  mouthPath: string;
  eyes: 'normal' | 'calm' | 'stressed';
}

export const JOURNAL_MOODS: ReadonlyArray<JournalMoodSpec> = [
  {
    id: 'happy',
    label: 'Happy',
    color: '#16A34A',
    eyes: 'normal',
    mouthPath: 'M6.8 12.2c.85 1.35 1.92 2 3.2 2s2.35-.65 3.2-2',
  },
  {
    id: 'calm',
    label: 'Calm',
    color: '#0284C7',
    eyes: 'calm',
    mouthPath: 'M7.4 12.8c.75.7 1.62 1 2.6 1s1.85-.3 2.6-1',
  },
  {
    id: 'neutral',
    label: 'Okay',
    color: '#64748B',
    eyes: 'normal',
    mouthPath: 'M7.2 13h5.6',
  },
  {
    id: 'low',
    label: 'Low',
    color: '#7C3AED',
    eyes: 'normal',
    mouthPath: 'M6.9 14c.85-1.15 1.88-1.7 3.1-1.7s2.25.55 3.1 1.7',
  },
  {
    id: 'stressed',
    label: 'Stressed',
    color: '#DC2626',
    eyes: 'stressed',
    mouthPath: 'M6.5 13.7l1.2-1 1.2 1 1.1-1 1.2 1 1.2-1 1.1 1',
  },
];

const MOOD_MAP = new Map<JournalMoodId, JournalMoodSpec>(
  JOURNAL_MOODS.map((m) => [m.id, m])
);

export function isValidJournalMood(value: unknown): value is JournalMoodId {
  return typeof value === 'string' && MOOD_MAP.has(value as JournalMoodId);
}

export function getJournalMoodSpec(
  mood?: JournalMoodId | null
): JournalMoodSpec | null {
  if (!mood) return null;
  return MOOD_MAP.get(mood) ?? null;
}
