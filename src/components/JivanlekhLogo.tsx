import React from 'react';

interface JivanlekhLogoProps {
  className?: string;
  variant?: 'tile' | 'mark';
}

/**
 * Official JivanLekh orange quill emblem (#F27F29 on #FCF4E9 warm tile).
 */
export function JivanlekhLogo({
  className = 'w-9 h-9',
  variant = 'tile',
}: JivanlekhLogoProps) {
  if (variant === 'mark') {
    return (
      <svg
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        <path
          d="M49.5 11.2c-9.8.3-19.6 5.2-26.2 12.8l3.6 1.2-5.4 2.1c-3.9 5.1-6.5 11.2-7.3 17.5-.1.7.5 1.1 1.1.8 1.5-.8 3.2-2.2 4.8-3.8l19.3-19.4c.6-.6 1.5.2.9.9L21 42.6c-.8.8-1.5 1.6-2.2 2.4-2.5 2.7-4.5 5.4-6.1 8.1-.5.9.2 2 1.2 1.8 1.3-.3 2.5-1.1 3.3-2.4 1.3-2.1 2.9-4.3 4.8-6.4 5.9-.3 11.5-2.1 16.2-5.1l-3.8-1.2 6.2-1.8c3.6-3.1 6.4-7 8.1-11.5l-4.2-.8 5.3-2.4c1.3-3.7 1.8-7.5 1.4-10.7-.1-.8-.8-1.4-1.7-1.4Z"
          fill="#F27F29"
        />
        <path
          d="M23.5 50.8h18.5"
          stroke="#F27F29"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <div
      className={`rounded-2xl bg-[#FCF4E9] dark:bg-[#2a1f16] border border-[#f27f29]/25 dark:border-[#f27f29]/35 flex items-center justify-center shrink-0 shadow-2xs overflow-hidden ${className}`}
    >
      <svg
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className="w-[82%] h-[82%]"
      >
        <path
          d="M49.5 11.2c-9.8.3-19.6 5.2-26.2 12.8l3.6 1.2-5.4 2.1c-3.9 5.1-6.5 11.2-7.3 17.5-.1.7.5 1.1 1.1.8 1.5-.8 3.2-2.2 4.8-3.8l19.3-19.4c.6-.6 1.5.2.9.9L21 42.6c-.8.8-1.5 1.6-2.2 2.4-2.5 2.7-4.5 5.4-6.1 8.1-.5.9.2 2 1.2 1.8 1.3-.3 2.5-1.1 3.3-2.4 1.3-2.1 2.9-4.3 4.8-6.4 5.9-.3 11.5-2.1 16.2-5.1l-3.8-1.2 6.2-1.8c3.6-3.1 6.4-7 8.1-11.5l-4.2-.8 5.3-2.4c1.3-3.7 1.8-7.5 1.4-10.7-.1-.8-.8-1.4-1.7-1.4Z"
          fill="#F27F29"
        />
        <path
          d="M23.5 50.8h18.5"
          stroke="#F27F29"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
