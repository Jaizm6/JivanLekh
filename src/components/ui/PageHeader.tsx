import React from 'react';

interface PageHeaderProps {
  eyebrow: string;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  className?: string;
}

/** Shared eyebrow label + large display title header pattern for top-level views. */
export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
  className = '',
}: PageHeaderProps) {
  return (
    <header
      className={`flex flex-wrap items-end justify-between gap-3 min-w-0 ${className}`}
    >
      <div className="min-w-0 space-y-0.5">
        <p className="jl-page-eyebrow">{eyebrow}</p>
        <h1 className="jl-page-title truncate">{title}</h1>
        {subtitle && (
          <p className="text-xs leading-snug" style={{ color: 'var(--jl-muted)' }}>
            {subtitle}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex items-center gap-2 shrink-0">{actions}</div>
      )}
    </header>
  );
}
