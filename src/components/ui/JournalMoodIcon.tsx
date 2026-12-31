import React from 'react';
import { getJournalMoodSpec } from '../../lib/journalMood';
import type { JournalMoodId } from '../../types/jivanlekh';

interface JournalMoodIconProps {
  mood: JournalMoodId;
  className?: string;
}

export function JournalMoodIcon({ mood, className = 'w-5 h-5' }: JournalMoodIconProps) {
  const spec = getJournalMoodSpec(mood);
  if (!spec) return null;

  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <circle cx="10" cy="10" r="8" />
      {spec.eyes === 'calm' ? (
        <>
          <path d="M6.4 8.3c.45-.55 1.15-.55 1.6 0" />
          <path d="M12 8.3c.45-.55 1.15-.55 1.6 0" />
        </>
      ) : spec.eyes === 'stressed' ? (
        <>
          <path d="M6.3 7.5l1.7 1.1" />
          <path d="M13.7 7.5l-1.7 1.1" />
          <circle cx="7.4" cy="9.2" r="0.6" fill="currentColor" stroke="none" />
          <circle cx="12.6" cy="9.2" r="0.6" fill="currentColor" stroke="none" />
        </>
      ) : (
        <>
          <circle cx="7.2" cy="8.2" r="0.8" fill="currentColor" stroke="none" />
          <circle cx="12.8" cy="8.2" r="0.8" fill="currentColor" stroke="none" />
        </>
      )}
      <path d={spec.mouthPath} />
    </svg>
  );
}
