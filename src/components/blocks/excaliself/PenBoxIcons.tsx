import type { PenBoxToolId } from './penBoxConfig';

interface ToolIconProps {
  toolId: PenBoxToolId;
  color: string;
  className?: string;
  tapePattern?:
    | 'solid'
    | 'checkered'
    | 'striped'
    | 'dotted'
    | 'grid'
    | 'chevron'
    | 'ribbon'
    | 'floral'
    | 'sheer';
  pencilMode?: 'pencil' | 'rainbow';
  highlighterTip?: 'flat' | 'round';
}

/**
 * Original JivanLekh vertical illustrated SVG tool artwork for the movable Pen Box.
 * Designed for crisp rendering on both light and dark skins without external assets.
 */
export function PenBoxToolSvg({
  toolId,
  color,
  className = 'w-6 h-9',
  tapePattern = 'striped',
  pencilMode = 'pencil',
  highlighterTip = 'flat',
}: ToolIconProps) {
  const safeColor = color || '#3b4cca';
  const isVeryLight =
    safeColor.toLowerCase() === '#ffffff' ||
    safeColor.toLowerCase() === '#fff' ||
    safeColor.toLowerCase() === '#fdfcf8';
  const strokeOutline = isVeryLight ? '#64748b' : 'rgba(15,23,42,0.28)';

  switch (toolId) {
    case 'fountain_pen':
      return (
        <svg viewBox="0 0 28 42" fill="none" className={className} aria-hidden="true">
          {/* Split metallic fountain nib */}
          <path
            d="M14 2.5L20 14.5L18.2 21H9.8L8 14.5L14 2.5Z"
            fill="#cbd5e1"
            stroke="#475569"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <line x1="14" y1="3" x2="14" y2="12.5" stroke="#1e293b" strokeWidth="1.15" />
          <circle cx="14" cy="13.8" r="1.5" fill={safeColor} stroke="#1e293b" strokeWidth="0.7" />
          {/* Collar ring in live ink colour */}
          <rect x="8.5" y="21" width="11" height="3.2" rx="1" fill={safeColor} stroke={strokeOutline} strokeWidth="0.8" />
          {/* Tapered barrel */}
          <path d="M8.5 24.2H19.5L19 40.5H9L8.5 24.2Z" fill="#334155" stroke="#0f172a" strokeWidth="0.9" />
          <rect x="10.4" y="25.5" width="2" height="13.5" rx="1" fill="rgba(255,255,255,0.22)" />
        </svg>
      );

    case 'ballpoint':
      return (
        <svg viewBox="0 0 28 42" fill="none" className={className} aria-hidden="true">
          {/* Ball tip */}
          <circle cx="14" cy="3.2" r="1.3" fill={safeColor} />
          {/* Metal precision cone */}
          <path d="M13 4.2L15 4.2L19 16.5H9L13 4.2Z" fill="#e2e8f0" stroke="#475569" strokeWidth="1" strokeLinejoin="round" />
          {/* Grip band */}
          <rect x="8.5" y="16.5" width="11" height="6" rx="1.2" fill={safeColor} stroke={strokeOutline} strokeWidth="0.8" />
          {/* Sleek body */}
          <rect x="8.5" y="22.5" width="11" height="18" rx="1.2" fill="#475569" stroke="#1e293b" strokeWidth="0.9" />
          <rect x="10.6" y="24" width="1.8" height="15" rx="0.9" fill="rgba(255,255,255,0.28)" />
        </svg>
      );

    case 'calligraphy':
      return (
        <svg viewBox="0 0 28 42" fill="none" className={className} aria-hidden="true">
          {/* Angled flat italic nib */}
          <path
            d="M10.5 6.8L17.5 3.4L20.2 15.8L19 20.5H9L7.8 15.8L10.5 6.8Z"
            fill="#cbd5e1"
            stroke="#334155"
            strokeWidth="1.05"
            strokeLinejoin="round"
          />
          <line x1="14" y1="5.2" x2="14" y2="14.2" stroke="#1e293b" strokeWidth="1.1" />
          <rect x="8.2" y="20.5" width="11.6" height="4.2" rx="1" fill={safeColor} stroke={strokeOutline} strokeWidth="0.8" />
          <path d="M8.4 24.7H19.6L19 40.5H9L8.4 24.7Z" fill="#1e293b" />
          <path d="M10.5 26H12.5V39H10.5V26Z" fill="rgba(255,255,255,0.2)" />
        </svg>
      );

    case 'pencil_hb':
      return (
        <svg viewBox="0 0 28 42" fill="none" className={className} aria-hidden="true">
          {pencilMode === 'rainbow' && (
            <defs>
              <linearGradient id="jlRainbowPencil" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ef4444" />
                <stop offset="33%" stopColor="#facc15" />
                <stop offset="66%" stopColor="#10b981" />
                <stop offset="100%" stopColor="#6366f1" />
              </linearGradient>
            </defs>
          )}
          {/* Graphite tip */}
          <path d="M14 2.5L16.3 8.2H11.7L14 2.5Z" fill={pencilMode === 'rainbow' ? 'url(#jlRainbowPencil)' : safeColor} stroke="#1e293b" strokeWidth="0.8" strokeLinejoin="round" />
          {/* Wood cone */}
          <path d="M11.7 8.2H16.3L19.6 16.5H8.4L11.7 8.2Z" fill="#f3d5b5" stroke="#8d6e63" strokeWidth="0.9" strokeLinejoin="round" />
          {/* Scalloped hex pencil edge */}
          <path d="M8.4 16.5Q10.3 15 12.1 16.5Q14 15 15.9 16.5Q17.7 15 19.6 16.5V40.5H8.4V16.5Z" fill="#475569" stroke="#1e293b" strokeWidth="0.9" />
          <rect x="11.8" y="16.2" width="4.4" height="24.2" fill={pencilMode === 'rainbow' ? 'url(#jlRainbowPencil)' : safeColor} fillOpacity="0.88" />
          <rect x="8.8" y="16.8" width="2.4" height="23.4" fill="rgba(255,255,255,0.16)" />
        </svg>
      );

    case 'highlighter':
      return (
        <svg viewBox="0 0 28 42" fill="none" className={className} aria-hidden="true">
          {/* Beveled chisel felt tip (flat) or rounded nib (round) */}
          {highlighterTip === 'round' ? (
            <path
              d="M9.5 14V8.5C9.5 5.2 11.5 3.2 14 3.2C16.5 3.2 18.5 5.2 18.5 8.5V14H9.5Z"
              fill={safeColor}
              stroke={strokeOutline}
              strokeWidth="0.9"
            />
          ) : (
            <path
              d="M9.5 7.5L18.5 3.5V14H9.5V7.5Z"
              fill={safeColor}
              stroke={strokeOutline}
              strokeWidth="0.9"
              strokeLinejoin="round"
            />
          )}
          {/* Collar */}
          <rect x="7.5" y="14" width="13" height="4.8" rx="1.2" fill="#334155" />
          {/* Chunky marker body */}
          <rect x="6.5" y="18.8" width="15" height="21.7" rx="2" fill="#475569" stroke="#1e293b" strokeWidth="0.9" />
          <rect x="6.5" y="29" width="15" height="5.5" fill={safeColor} stroke={strokeOutline} strokeWidth="0.6" />
          <rect x="8.4" y="20.4" width="2.2" height="18.5" rx="1" fill="rgba(255,255,255,0.22)" />
        </svg>
      );

    case 'tape': {
      const clipId = `jl-tape-clip-${tapePattern}`;
      return (
        <svg viewBox="0 0 28 42" fill="none" className={className} aria-hidden="true">
          <defs>
            <clipPath id={clipId}>
              <rect x="7" y="8" width="14" height="31" rx="3.5" />
            </clipPath>
          </defs>
          {/* Live masking tape icon matching active pattern */}
          <rect
            x="7"
            y="8"
            width="14"
            height="31"
            rx="3.5"
            fill={tapePattern === 'ribbon' ? 'transparent' : safeColor}
            fillOpacity={tapePattern === 'sheer' ? 0.42 : 1}
            stroke={tapePattern === 'ribbon' ? safeColor : strokeOutline}
            strokeWidth={tapePattern === 'ribbon' ? 1.8 : 0.9}
          />
          <g clipPath={`url(#${clipId})`}>
            {tapePattern === 'striped' && (
              <path
                d="M5 13L13 5M5 20L20 5M5 27L22 10M5 34L22 17M5 41L22 24M11 42L22 31"
                stroke="rgba(255,255,255,0.68)"
                strokeWidth="2.1"
              />
            )}
            {tapePattern === 'checkered' && (
              <g fill="rgba(255,255,255,0.88)">
                <rect x="7" y="8" width="7" height="7.5" />
                <rect x="14" y="15.5" width="7" height="7.5" />
                <rect x="7" y="23" width="7" height="7.5" />
                <rect x="14" y="30.5" width="7" height="8.5" />
              </g>
            )}
            {tapePattern === 'dotted' && (
              <g fill="rgba(255,255,255,0.86)">
                <circle cx="10.5" cy="13.5" r="1.5" />
                <circle cx="17.5" cy="13.5" r="1.5" />
                <circle cx="14" cy="20" r="1.5" />
                <circle cx="10.5" cy="26.5" r="1.5" />
                <circle cx="17.5" cy="26.5" r="1.5" />
                <circle cx="14" cy="33" r="1.5" />
              </g>
            )}
            {tapePattern === 'grid' && (
              <path
                d="M11.6 8V39M16.4 8V39M7 14H21M7 20H21M7 26H21M7 32H21"
                stroke="rgba(255,255,255,0.68)"
                strokeWidth="1"
              />
            )}
            {tapePattern === 'chevron' && (
              <path
                d="M6.5 15L14 9.5L21.5 15M6.5 22L14 16.5L21.5 22M6.5 29L14 23.5L21.5 29M6.5 36L14 30.5L21.5 36"
                stroke="rgba(255,255,255,0.84)"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {tapePattern === 'floral' && (
              <g>
                {[15, 25, 34].map((cy) => (
                  <g key={cy}>
                    <circle cx="14" cy={cy - 2.3} r="1.4" fill="rgba(255,255,255,0.88)" />
                    <circle cx="16.2" cy={cy - 0.7} r="1.4" fill="rgba(255,255,255,0.88)" />
                    <circle cx="15.3" cy={cy + 1.9} r="1.4" fill="rgba(255,255,255,0.88)" />
                    <circle cx="12.7" cy={cy + 1.9} r="1.4" fill="rgba(255,255,255,0.88)" />
                    <circle cx="11.8" cy={cy - 0.7} r="1.4" fill="rgba(255,255,255,0.88)" />
                    <circle cx="14" cy={cy} r="1.2" fill="#fef08a" />
                  </g>
                ))}
              </g>
            )}
            {tapePattern === 'sheer' && (
              <path
                d="M4 16L18 2M4 30L24 10M8 42L24 26"
                stroke="rgba(255,255,255,0.38)"
                strokeWidth="3.5"
              />
            )}
          </g>
          {tapePattern === 'ribbon' && (
            <rect
              x="9.6"
              y="10.6"
              width="8.8"
              height="25.8"
              rx="1.8"
              fill="none"
              stroke={safeColor}
              strokeWidth="0.95"
              strokeOpacity="0.72"
            />
          )}
          {/* Subtle top cap rim */}
          <path d="M8.5 9.5Q14 7.5 19.5 9.5" stroke="rgba(15,23,42,0.22)" strokeWidth="0.8" />
        </svg>
      );
    }

    case 'bucket':
      return (
        <svg viewBox="0 0 28 42" fill="none" className={className} aria-hidden="true">
          {/* Paint drop pouring out */}
          <path
            d="M4.5 18.5C4.5 18.5 7 22 7 24.2C7 25.6 5.9 26.8 4.5 26.8C3.1 26.8 2 25.6 2 24.2C2 22 4.5 18.5 4.5 18.5Z"
            fill={safeColor}
            stroke={strokeOutline}
            strokeWidth="0.8"
          />
          {/* Tilted bucket body */}
          <path
            d="M6.5 16L16.5 6L24.5 14L14.5 24C13.6 24.9 12.2 24.9 11.3 24L6.5 19.2C5.6 18.3 5.6 16.9 6.5 16Z"
            fill="#e2e8f0"
            stroke="#334155"
            strokeWidth="1.05"
            strokeLinejoin="round"
          />
          {/* Live fill colour band inside rim */}
          <path
            d="M8 14.5L16 6.5L22.5 13L18.5 17C14.5 18.2 10.8 17.5 8 14.5Z"
            fill={safeColor}
            stroke={strokeOutline}
            strokeWidth="0.7"
          />
          {/* Curved bail handle */}
          <path
            d="M15 8C14.5 4.2 17.8 2.2 20.4 4.2C22.4 5.7 22.6 8.8 20.8 10.6"
            stroke="#475569"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
          {/* Stand/stem handle */}
          <rect
            x="12.5"
            y="24"
            width="3.2"
            height="15.5"
            rx="1.2"
            fill="#475569"
            stroke="#1e293b"
            strokeWidth="0.85"
          />
        </svg>
      );

    case 'laser':
      return (
        <svg viewBox="0 0 28 42" fill="none" className={className} aria-hidden="true">
          {/* Glowing emitter aura in live laser color */}
          <circle cx="14" cy="6.2" r="5" fill={safeColor} fillOpacity="0.26" />
          <path d="M12.2 6.8L14 2.6L15.8 6.8H12.2Z" fill={safeColor} />
          <rect x="10.2" y="7" width="7.6" height="4.2" rx="1" fill={safeColor} />
          {/* Sleek metallic body */}
          <rect x="8.5" y="11.2" width="11" height="29.3" rx="2" fill="#e2e8f0" stroke="#475569" strokeWidth="0.9" />
          <rect x="11.5" y="13.5" width="5" height="24.5" rx="1" fill="#334155" />
          <circle cx="14" cy="21" r="1.9" fill={safeColor} />
        </svg>
      );

    case 'eraser':
      return (
        <svg viewBox="0 0 28 42" fill="none" className={className} aria-hidden="true">
          {/* Soft pink rubber top */}
          <rect x="6.5" y="9" width="15" height="12" rx="3" fill="#fda4af" stroke="#be123c" strokeWidth="0.9" />
          {/* Protective sleeve */}
          <rect x="6.2" y="19" width="15.6" height="20.5" rx="2" fill="#475569" stroke="#1e293b" strokeWidth="0.9" />
          <rect x="8.2" y="21.5" width="11.6" height="4" rx="1" fill="#cbd5e1" fillOpacity="0.35" />
        </svg>
      );

    case 'select_lasso':
      return (
        <svg viewBox="0 0 28 42" fill="none" className={className} aria-hidden="true">
          {/* Dashed lasso loop */}
          <ellipse
            cx="14"
            cy="12.5"
            rx="7.5"
            ry="6.5"
            stroke={color || '#6366f1'}
            strokeWidth="2"
            strokeDasharray="3.2 2.4"
          />
          <circle cx="14" cy="19" r="2.2" fill="#ffffff" stroke="#334155" strokeWidth="1.2" />
          {/* Handle */}
          <path d="M13 21.2H15L16.5 39.5H11.5L13 21.2Z" fill="#64748b" stroke="#1e293b" strokeWidth="0.9" strokeLinejoin="round" />
        </svg>
      );
  }
}
