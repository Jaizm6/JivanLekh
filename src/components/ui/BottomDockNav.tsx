import React from 'react';
import { BookOpen, Calendar, Pin, Star, Tag } from 'lucide-react';

export type BottomDockTabId =
  | 'notes'
  | 'notebooks'
  | 'tags'
  | 'calendar'
  | 'pinned'
  | 'starred';

function DockNotesStackIcon({ className = 'w-[19px] h-[19px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M6.5 17.5H5.8C4.69543 17.5 3.8 16.6046 3.8 15.5V5.8C3.8 4.69543 4.69543 3.8 5.8 3.8H14.5C15.6046 3.8 16.5 4.69543 16.5 5.8V6.5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <rect
        x="7.2"
        y="6.8"
        width="13"
        height="13.4"
        rx="2.6"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="M10.4 10.6H17M10.4 13.5H17M10.4 16.4H14.8"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

export interface BottomDockNavProps {
  activeTab: BottomDockTabId;
  onSelectTab: (tab: BottomDockTabId) => void;
  navRef?: React.Ref<HTMLElement>;
}

export function BottomDockNav({
  activeTab,
  onSelectTab,
  navRef,
}: BottomDockNavProps) {
  const tabs: ReadonlyArray<{
    id: BottomDockTabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'notes', label: 'Notes', icon: DockNotesStackIcon },
    { id: 'notebooks', label: 'Notebooks', icon: BookOpen },
    { id: 'tags', label: 'Tags', icon: Tag },
    { id: 'calendar', label: 'Calendar', icon: Calendar },
    { id: 'pinned', label: 'Pinned', icon: Pin },
    { id: 'starred', label: 'Starred', icon: Star },
  ];

  return (
    <nav
      ref={navRef}
      aria-label="Bottom navigation"
      className="shrink-0 border-t border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] py-1 pl-[max(0.375rem,var(--jl-safe-left))] pr-[max(0.375rem,var(--jl-safe-right))] pb-[max(0.25rem,var(--jl-safe-bottom))] select-none z-30"
    >
      <div className="relative grid grid-cols-6 items-center gap-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-label={tab.label}
              title={tab.label}
              aria-current={active ? 'page' : undefined}
              data-testid={`bottom-nav-${tab.id}`}
              onClick={() => onSelectTab(tab.id)}
              className={`relative h-[36px] rounded-xl flex items-center justify-center transition-colors m3-spring active:scale-95 before:content-[''] before:absolute before:-inset-y-1 before:inset-x-0 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--jl-primary)] ${
                active
                  ? 'bg-[var(--jl-primary-container)] text-[var(--jl-on-primary-container)]'
                  : 'text-[var(--jl-muted)] hover:text-[var(--jl-heading)] hover:bg-[var(--jl-surface-container)]'
              }`}
            >
              <Icon className="w-[18px] h-[18px] stroke-[2] shrink-0" />
            </button>
          );
        })}
      </div>
    </nav>
  );
}
