import React from 'react';
import { isImageCachedSync, markImageCached } from '../utils/motion';
import type { NotebookCoverPatternId, NotebookItem } from '../types/jivanlekh';

export type NotebookCoverCategory =
  | 'Solids'
  | 'Gradients'
  | 'Patterns'
  | 'Geometric'
  | 'Scenes';

export const NOTEBOOK_COVER_CATEGORIES: {
  id: 'All' | NotebookCoverCategory;
  label: string;
}[] = [
  { id: 'All', label: 'All' },
  { id: 'Solids', label: 'Solids' },
  { id: 'Gradients', label: 'Gradients' },
  { id: 'Patterns', label: 'Patterns' },
  { id: 'Geometric', label: 'Geometric' },
  { id: 'Scenes', label: 'Scenes' },
];

export interface NotebookCoverSpec {
  id: string;
  label: string;
  category: NotebookCoverCategory;
  accentHex: string;
  textTone: 'light' | 'dark';
  baseStyle: React.CSSProperties;
  renderOverlay?: () => React.ReactNode;
}

/**
 * Curated 45-cover catalog.
 * Every cover pairs a distinct hue with a distinct silhouette/pattern
 * so no two covers are visually confusable to the human eye at any size.
 */
export const NOTEBOOK_COVER_CATALOG: NotebookCoverSpec[] = [
  // =========================================================================
  // 1. SOLIDS (8 unmistakably separated hues)
  // =========================================================================
  {
    id: 'solid-crimson',
    label: 'Crimson Red',
    category: 'Solids',
    accentHex: '#E11D48',
    textTone: 'light',
    baseStyle: { backgroundColor: '#E11D48' },
  },
  {
    id: 'solid-marigold',
    label: 'Marigold',
    category: 'Solids',
    accentHex: '#D97706',
    textTone: 'dark',
    baseStyle: { backgroundColor: '#F59E0B' },
  },
  {
    id: 'solid-emerald',
    label: 'Emerald',
    category: 'Solids',
    accentHex: '#059669',
    textTone: 'light',
    baseStyle: { backgroundColor: '#059669' },
  },
  {
    id: 'solid-cobalt',
    label: 'Cobalt Blue',
    category: 'Solids',
    accentHex: '#2563EB',
    textTone: 'light',
    baseStyle: { backgroundColor: '#2563EB' },
  },
  {
    id: 'solid-plum',
    label: 'Royal Plum',
    category: 'Solids',
    accentHex: '#7C3AED',
    textTone: 'light',
    baseStyle: { backgroundColor: '#7C3AED' },
  },
  {
    id: 'solid-graphite',
    label: 'Graphite',
    category: 'Solids',
    accentHex: '#334155',
    textTone: 'light',
    baseStyle: { backgroundColor: '#273142' },
  },
  {
    id: 'solid-terracotta',
    label: 'Terracotta Clay',
    category: 'Solids',
    accentHex: '#C2410C',
    textTone: 'light',
    baseStyle: { backgroundColor: '#C2410C' },
  },
  {
    id: 'solid-teal',
    label: 'Peacock Teal',
    category: 'Solids',
    accentHex: '#0D9488',
    textTone: 'light',
    baseStyle: { backgroundColor: '#0D9488' },
  },

  // =========================================================================
  // 2. GRADIENTS (6 dramatically contrasting two-tone color stories)
  // =========================================================================
  {
    id: 'grad-sunset-blaze',
    label: 'Sunset Blaze',
    category: 'Gradients',
    accentHex: '#F97316',
    textTone: 'light',
    baseStyle: {
      backgroundImage: 'linear-gradient(145deg, #FF3B5C 0%, #FF8A2B 58%, #FFD166 100%)',
    },
  },
  {
    id: 'grad-northern-aurora',
    label: 'Northern Aurora',
    category: 'Gradients',
    accentHex: '#0D9488',
    textTone: 'light',
    baseStyle: {
      backgroundImage: 'linear-gradient(155deg, #14B8A6 0%, #0F4C81 55%, #1E1B4B 100%)',
    },
  },
  {
    id: 'grad-tropical-lagoon',
    label: 'Tropical Lagoon',
    category: 'Gradients',
    accentHex: '#0284C7',
    textTone: 'light',
    baseStyle: {
      backgroundImage: 'linear-gradient(145deg, #34D399 0%, #06B6D4 55%, #2563EB 100%)',
    },
  },
  {
    id: 'grad-wild-berry',
    label: 'Wild Berry',
    category: 'Gradients',
    accentHex: '#DB2777',
    textTone: 'light',
    baseStyle: {
      backgroundImage: 'linear-gradient(145deg, #F472B6 0%, #C026D3 52%, #4338CA 100%)',
    },
  },
  {
    id: 'grad-obsidian-bronze',
    label: 'Obsidian Gold',
    category: 'Gradients',
    accentHex: '#B45309',
    textTone: 'light',
    baseStyle: {
      backgroundImage: 'linear-gradient(150deg, #18181B 0%, #3F2A1D 58%, #B45309 100%)',
    },
  },
  {
    id: 'grad-forest-lime',
    label: 'Moss & Citrus',
    category: 'Gradients',
    accentHex: '#15803D',
    textTone: 'light',
    baseStyle: {
      backgroundImage: 'linear-gradient(145deg, #A3E635 0%, #16A34A 55%, #064E3B 100%)',
    },
  },

  // =========================================================================
  // 3. PATTERNS (10 distinct textures, each on its own unmistakable color)
  // =========================================================================
  {
    id: 'pat-polka-coral',
    label: 'Coral Polka',
    category: 'Patterns',
    accentHex: '#F43F5E',
    textTone: 'light',
    baseStyle: {
      backgroundColor: '#F43F5E',
      backgroundImage:
        'radial-gradient(rgba(255,255,255,0.42) 2.2px, transparent 2.2px), linear-gradient(155deg, #FB7185 0%, #E11D48 100%)',
      backgroundSize: '14px 14px, 100% 100%',
    },
  },
  {
    id: 'pat-stripes-indigo',
    label: 'Indigo Stripes',
    category: 'Patterns',
    accentHex: '#4F46E5',
    textTone: 'light',
    baseStyle: {
      backgroundColor: '#4338CA',
      backgroundImage:
        'repeating-linear-gradient(-45deg, rgba(255,255,255,0.18) 0 7px, transparent 7px 15px), linear-gradient(160deg, #6366F1 0%, #312E81 100%)',
    },
  },
  {
    id: 'pat-blueprint-grid',
    label: 'Blueprint Grid',
    category: 'Patterns',
    accentHex: '#1D4ED8',
    textTone: 'light',
    baseStyle: {
      backgroundColor: '#1E40AF',
      backgroundImage:
        'linear-gradient(rgba(255,255,255,0.22) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.22) 1px, transparent 1px), linear-gradient(155deg, #2563EB 0%, #1E3A8A 100%)',
      backgroundSize: '16px 16px, 16px 16px, 100% 100%',
    },
  },
  {
    id: 'pat-gingham-forest',
    label: 'Forest Weave',
    category: 'Patterns',
    accentHex: '#047857',
    textTone: 'light',
    baseStyle: {
      backgroundColor: '#047857',
      backgroundImage:
        'repeating-linear-gradient(0deg, rgba(255,255,255,0.13) 0 10px, transparent 10px 20px), repeating-linear-gradient(90deg, rgba(0,0,0,0.12) 0 10px, transparent 10px 20px)',
    },
  },
  {
    id: 'pat-chevron-amber',
    label: 'Amber Chevron',
    category: 'Patterns',
    accentHex: '#D97706',
    textTone: 'light',
    baseStyle: {
      backgroundColor: '#D97706',
      backgroundImage: 'linear-gradient(155deg, #F59E0B 0%, #B45309 100%)',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full opacity-35"
        aria-hidden="true"
      >
        {[16, 38, 60, 82, 104, 126, 148].map((y) => (
          <path
            key={y}
            d={`M-10 ${y + 8} L10 ${y - 4} L30 ${y + 8} L50 ${y - 4} L70 ${y + 8} L90 ${y - 4} L110 ${y + 8} L130 ${y - 4}`}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </svg>
    ),
  },
  {
    id: 'pat-kraft-ruled',
    label: 'Classic Ruled',
    category: 'Patterns',
    accentHex: '#B45309',
    textTone: 'dark',
    baseStyle: {
      backgroundColor: '#FAF3E0',
      backgroundImage:
        'linear-gradient(rgba(59,130,246,0.22) 1px, transparent 1px)',
      backgroundSize: '100% 15px',
      backgroundPosition: '0 14px',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="none"
        className="w-full h-full"
        aria-hidden="true"
      >
        <line
          x1="28"
          y1="0"
          x2="28"
          y2="160"
          stroke="#EF4444"
          strokeOpacity="0.55"
          strokeWidth="1.6"
        />
        <rect
          x="36"
          y="24"
          width="66"
          height="18"
          rx="4"
          fill="#FFFFFF"
          fillOpacity="0.82"
          stroke="#D6C7A1"
          strokeWidth="1"
        />
        <line x1="44" y1="33" x2="94" y2="33" stroke="#94A3B8" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'pat-honeycomb-gold',
    label: 'Gold Honeycomb',
    category: 'Patterns',
    accentHex: '#B45309',
    textTone: 'dark',
    baseStyle: {
      backgroundColor: '#FFFBEB',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        <defs>
          <pattern id="jl-hex" width="28" height="32" patternUnits="userSpaceOnUse">
            <polygon
              points="14,1 27,8.5 27,23.5 14,31 1,23.5 1,8.5"
              fill="none"
              stroke="#D97706"
              strokeOpacity="0.48"
              strokeWidth="1.6"
            />
          </pattern>
        </defs>
        <rect width="120" height="160" fill="url(#jl-hex)" />
        <polygon points="42,41 55,48.5 55,63.5 42,71 29,63.5 29,48.5" fill="#F59E0B" fillOpacity="0.34" />
        <polygon points="84,89 97,96.5 97,111.5 84,119 71,111.5 71,96.5" fill="#D97706" fillOpacity="0.28" />
      </svg>
    ),
  },
  {
    id: 'pat-checker-mint',
    label: 'Mint Checker',
    category: 'Patterns',
    accentHex: '#059669',
    textTone: 'dark',
    baseStyle: {
      backgroundColor: '#A7F3D0',
      backgroundImage:
        'conic-gradient(#065F46 90deg, #A7F3D0 90deg 180deg, #065F46 180deg 270deg, #A7F3D0 270deg)',
      backgroundSize: '30px 30px',
    },
  },
  {
    id: 'pat-terrazzo-cream',
    label: 'Cream Terrazzo',
    category: 'Patterns',
    accentHex: '#E11D48',
    textTone: 'dark',
    baseStyle: {
      backgroundColor: '#F8F5EE',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        <polygon points="14,18 32,12 28,30 12,28" fill="#E11D48" />
        <polygon points="56,14 78,20 68,36 50,28" fill="#0D9488" />
        <polygon points="94,16 112,28 98,42 88,30" fill="#F59E0B" />
        <polygon points="20,56 42,48 46,68 24,72" fill="#1E3A8A" />
        <polygon points="66,54 88,62 78,78 62,70" fill="#FB7185" />
        <polygon points="96,68 114,76 106,96 90,86" fill="#059669" />
        <polygon points="12,96 34,90 36,112 16,114" fill="#F59E0B" />
        <polygon points="52,96 74,102 68,122 48,114" fill="#1E293B" />
        <polygon points="88,112 110,118 102,138 84,130" fill="#E11D48" />
        <polygon points="18,134 40,128 46,148 22,150" fill="#0D9488" />
        <polygon points="60,136 78,142 70,156 56,148" fill="#D97706" />
      </svg>
    ),
  },
  {
    id: 'pat-marble-noir',
    label: 'Noir Marble',
    category: 'Patterns',
    accentHex: '#D97706',
    textTone: 'light',
    baseStyle: {
      backgroundImage: 'linear-gradient(155deg, #18181B 0%, #09090B 100%)',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        <path d="M-10 30 Q26 14 54 44 T130 34" fill="none" stroke="#FDE68A" strokeWidth="2.2" strokeOpacity="0.65" />
        <path d="M-10 38 Q30 22 58 52 T130 42" fill="none" stroke="#FFFFFF" strokeWidth="0.9" strokeOpacity="0.28" />
        <path d="M-10 108 Q36 78 72 106 T132 88" fill="none" stroke="#F59E0B" strokeWidth="2.6" strokeOpacity="0.58" />
        <path d="M10 165 Q48 124 88 142 T130 126" fill="none" stroke="#E2E8F0" strokeWidth="1.4" strokeOpacity="0.35" />
      </svg>
    ),
  },
  // =========================================================================
  // 4. GEOMETRIC (11 distinct architectural motifs + distinct palettes)
  // =========================================================================
  {
    id: 'geo-concentric-orbs',
    label: 'Emerald Orbs',
    category: 'Geometric',
    accentHex: '#059669',
    textTone: 'light',
    baseStyle: {
      backgroundImage: 'linear-gradient(155deg, #10B981 0%, #047857 100%)',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        <circle cx="28" cy="36" r="42" fill="#A7F3D0" fillOpacity="0.28" />
        <circle cx="96" cy="126" r="52" fill="#064E3B" fillOpacity="0.34" />
        <circle cx="94" cy="36" r="16" fill="#D1FAE5" fillOpacity="0.32" />
        <circle cx="48" cy="96" r="24" fill="#34D399" fillOpacity="0.32" />
      </svg>
    ),
  },
  {
    id: 'geo-folded-prism',
    label: 'Cobalt Prism',
    category: 'Geometric',
    accentHex: '#0284C7',
    textTone: 'light',
    baseStyle: {
      backgroundImage: 'linear-gradient(155deg, #38BDF8 0%, #1D4ED8 100%)',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        <polygon points="0,0 76,0 0,88" fill="#0369A1" fillOpacity="0.4" />
        <polygon points="120,24 120,160 28,160" fill="#1E3A8A" fillOpacity="0.35" />
        <polygon points="60,42 114,126 6,126" fill="#BAE6FD" fillOpacity="0.28" />
      </svg>
    ),
  },
  {
    id: 'geo-diamond-mosaic',
    label: 'Violet Diamonds',
    category: 'Geometric',
    accentHex: '#7C3AED',
    textTone: 'light',
    baseStyle: {
      backgroundImage: 'linear-gradient(155deg, #8B5CF6 0%, #4C1D95 100%)',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        <polygon points="60,18 100,66 60,114 20,66" fill="#DDD6FE" fillOpacity="0.24" />
        <polygon points="60,36 86,66 60,96 34,66" fill="#C4B5FD" fillOpacity="0.34" />
        <polygon points="22,120 38,136 22,152 6,136" fill="#F5D0FE" fillOpacity="0.25" />
        <polygon points="98,120 114,136 98,152 82,136" fill="#F5D0FE" fillOpacity="0.25" />
      </svg>
    ),
  },
  {
    id: 'geo-terracotta-arches',
    label: 'Terracotta Arch',
    category: 'Geometric',
    accentHex: '#C2410C',
    textTone: 'light',
    baseStyle: {
      backgroundColor: '#FDE6C4',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        <path d="M16 160 V78 A44 44 0 0 1 104 78 V160 Z" fill="#C2410C" />
        <path d="M34 160 V94 A26 26 0 0 1 86 94 V160 Z" fill="#EA580C" />
        <circle cx="88" cy="30" r="14" fill="#F59E0B" />
      </svg>
    ),
  },
  {
    id: 'geo-bauhaus-blocks',
    label: 'Bauhaus Blocks',
    category: 'Geometric',
    accentHex: '#0F766E',
    textTone: 'light',
    baseStyle: {
      backgroundColor: '#F5EFE6',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        <rect x="0" y="0" width="60" height="72" fill="#0F766E" />
        <rect x="60" y="0" width="60" height="72" fill="#F59E0B" />
        <rect x="0" y="72" width="60" height="88" fill="#1E293B" />
        <rect x="60" y="72" width="60" height="88" fill="#E11D48" />
        <circle cx="60" cy="72" r="24" fill="#FAF7F0" />
      </svg>
    ),
  },
  {
    id: 'geo-eclipse-rings',
    label: 'Midnight Rings',
    category: 'Geometric',
    accentHex: '#D97706',
    textTone: 'light',
    baseStyle: {
      backgroundImage: 'linear-gradient(155deg, #1E293B 0%, #090D16 100%)',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        <circle cx="60" cy="74" r="46" fill="none" stroke="#FBBF24" strokeWidth="2" strokeOpacity="0.4" />
        <circle cx="60" cy="74" r="32" fill="none" stroke="#FBBF24" strokeWidth="2.5" strokeOpacity="0.7" />
        <circle cx="60" cy="74" r="16" fill="#F59E0B" />
        <circle cx="66" cy="70" r="14" fill="#0F172A" />
      </svg>
    ),
  },
  {
    id: 'geo-sunburst-retro',
    label: 'Retro Sunburst',
    category: 'Geometric',
    accentHex: '#DC2626',
    textTone: 'dark',
    baseStyle: {
      backgroundColor: '#FEF3C7',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        <polygon points="60,145 -20,20 12,0" fill="#DC2626" fillOpacity="0.85" />
        <polygon points="60,145 36,0 64,0" fill="#0D9488" fillOpacity="0.82" />
        <polygon points="60,145 88,0 124,0" fill="#F59E0B" fillOpacity="0.88" />
        <polygon points="60,145 140,42 140,86" fill="#DC2626" fillOpacity="0.78" />
        <polygon points="60,145 -20,86 -20,46" fill="#0D9488" fillOpacity="0.78" />
        <circle cx="60" cy="145" r="30" fill="#FEF3C7" />
        <circle cx="60" cy="145" r="20" fill="#EA580C" />
      </svg>
    ),
  },
  {
    id: 'geo-rainbow-ribbon',
    label: 'Pastel Arches',
    category: 'Geometric',
    accentHex: '#E11D48',
    textTone: 'dark',
    baseStyle: {
      backgroundColor: '#FFF1F2',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        <circle cx="0" cy="160" r="136" fill="none" stroke="#E11D48" strokeWidth="18" />
        <circle cx="0" cy="160" r="116" fill="none" stroke="#F59E0B" strokeWidth="18" />
        <circle cx="0" cy="160" r="96" fill="none" stroke="#10B981" strokeWidth="18" />
        <circle cx="0" cy="160" r="76" fill="none" stroke="#2563EB" strokeWidth="18" />
        <circle cx="0" cy="160" r="56" fill="none" stroke="#4338CA" strokeWidth="18" />
      </svg>
    ),
  },
  {
    id: 'geo-topography-slate',
    label: 'Topo Contour',
    category: 'Geometric',
    accentHex: '#0F766E',
    textTone: 'light',
    baseStyle: {
      backgroundImage: 'linear-gradient(155deg, #115E59 0%, #042F2E 100%)',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        {[12, 24, 38, 54, 72, 92].map((r) => (
          <ellipse
            key={r}
            cx="32"
            cy="52"
            rx={r * 1.15}
            ry={r * 0.78}
            transform="rotate(-18 32 52)"
            fill="none"
            stroke="#5EEAD4"
            strokeOpacity="0.42"
            strokeWidth="1.4"
          />
        ))}
        {[14, 28, 44, 62].map((r) => (
          <ellipse
            key={`b-${r}`}
            cx="94"
            cy="132"
            rx={r * 1.1}
            ry={r * 0.72}
            transform="rotate(24 94 132)"
            fill="none"
            stroke="#99F6E4"
            strokeOpacity="0.35"
            strokeWidth="1.4"
          />
        ))}
      </svg>
    ),
  },
  {
    id: 'geo-optical-waves',
    label: 'Optical Waves',
    category: 'Geometric',
    accentHex: '#86198F',
    textTone: 'light',
    baseStyle: {
      backgroundColor: '#701A75',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        {[12, 36, 60, 84, 108, 132, 156].map((y) => (
          <path
            key={y}
            d={`M-10 ${y} Q20 ${y - 14} 50 ${y} T110 ${y} T140 ${y}`}
            fill="none"
            stroke="#FDF4FF"
            strokeWidth="7"
            strokeOpacity="0.88"
          />
        ))}
      </svg>
    ),
  },
  {
    id: 'geo-monochrome-maze',
    label: 'Obsidian Deco',
    category: 'Geometric',
    accentHex: '#18181B',
    textTone: 'light',
    baseStyle: { backgroundColor: '#111113' },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        <rect x="12" y="16" width="96" height="128" fill="none" stroke="#F4F4F5" strokeWidth="2.2" />
        <rect x="24" y="28" width="72" height="104" fill="none" stroke="#F4F4F5" strokeWidth="1.8" strokeOpacity="0.82" />
        <rect x="36" y="40" width="48" height="80" fill="none" stroke="#F4F4F5" strokeWidth="1.6" strokeOpacity="0.68" />
        <rect x="48" y="54" width="24" height="52" fill="#F4F4F5" />
        <line x1="60" y1="16" x2="60" y2="54" stroke="#F4F4F5" strokeWidth="1.6" />
        <line x1="60" y1="106" x2="60" y2="144" stroke="#F4F4F5" strokeWidth="1.6" />
      </svg>
    ),
  },

  // =========================================================================
  // 5. SCENES (10 immediately recognizable illustrated landscapes)
  // =========================================================================
  {
    id: 'scene-alpine-peaks',
    label: 'Alpine Peaks',
    category: 'Scenes',
    accentHex: '#0284C7',
    textTone: 'light',
    baseStyle: {
      backgroundImage: 'linear-gradient(180deg, #BAE6FD 0%, #38BDF8 55%, #0369A1 100%)',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        <circle cx="92" cy="30" r="11" fill="#FEF9C3" fillOpacity="0.92" />
        <polygon points="-8,142 36,64 82,142" fill="#1D4ED8" fillOpacity="0.65" />
        <polygon points="36,64 25,84 36,80 46,84" fill="#F8FAFC" fillOpacity="0.92" />
        <polygon points="36,160 84,74 132,160" fill="#0F3C73" />
        <polygon points="84,74 73,94 84,89 95,94" fill="#FFFFFF" fillOpacity="0.95" />
        <polygon points="-12,160 44,100 102,160" fill="#0B2447" />
      </svg>
    ),
  },
  {
    id: 'scene-golden-sunset',
    label: 'Ocean Sunset',
    category: 'Scenes',
    accentHex: '#EA580C',
    textTone: 'light',
    baseStyle: {
      backgroundImage: 'linear-gradient(180deg, #FB7185 0%, #FB923C 52%, #FDE047 100%)',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        <circle cx="60" cy="90" r="26" fill="#FFFBEB" />
        <rect x="0" y="96" width="120" height="64" fill="#9A3412" fillOpacity="0.72" />
        <rect x="34" y="102" width="52" height="4" rx="2" fill="#FDE68A" fillOpacity="0.8" />
        <rect x="42" y="112" width="36" height="3.5" rx="2" fill="#FDE68A" fillOpacity="0.62" />
        <rect x="48" y="122" width="24" height="3" rx="1.5" fill="#FDE68A" fillOpacity="0.45" />
      </svg>
    ),
  },
  {
    id: 'scene-starry-moon',
    label: 'Midnight Moon',
    category: 'Scenes',
    accentHex: '#312E81',
    textTone: 'light',
    baseStyle: {
      backgroundImage: 'linear-gradient(180deg, #090D24 0%, #1E1B4B 62%, #312E81 100%)',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        <circle cx="24" cy="24" r="1.5" fill="#FEF9C3" />
        <circle cx="96" cy="28" r="1.8" fill="#FEF9C3" />
        <circle cx="84" cy="52" r="1.2" fill="#E0E7FF" />
        <circle cx="32" cy="64" r="1.4" fill="#E0E7FF" />
        <circle cx="102" cy="72" r="1.2" fill="#FEF9C3" />
        <circle cx="16" cy="84" r="1.3" fill="#C7D2FE" />
        <path
          d="M68 28 A18 18 0 1 0 68 62 A14 14 0 1 1 68 28 Z"
          fill="#FEF08A"
        />
        <path d="M0 132 Q36 108 72 126 T120 118 V160 H0 Z" fill="#0F172A" />
        <path d="M0 144 Q42 128 84 142 T120 136 V160 H0 Z" fill="#020617" />
      </svg>
    ),
  },
  {
    id: 'scene-pine-mist',
    label: 'Misty Pines',
    category: 'Scenes',
    accentHex: '#047857',
    textTone: 'light',
    baseStyle: {
      backgroundImage: 'linear-gradient(180deg, #D1FAE5 0%, #6EE7B7 52%, #059669 100%)',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        <circle cx="86" cy="34" r="13" fill="#FFFFFF" fillOpacity="0.72" />
        <path d="M0 112 Q45 92 120 108 V160 H0 Z" fill="#047857" fillOpacity="0.65" />
        {/* Pine tree silhouettes */}
        <polygon points="18,86 4,132 32,132" fill="#064E3B" />
        <polygon points="44,96 30,140 58,140" fill="#065F46" />
        <polygon points="74,82 58,134 90,134" fill="#022C22" />
        <polygon points="104,94 90,142 118,142" fill="#064E3B" />
        <rect x="0" y="132" width="120" height="28" fill="#022C22" />
      </svg>
    ),
  },
  {
    id: 'scene-ocean-wave',
    label: 'Coastal Waves',
    category: 'Scenes',
    accentHex: '#0284C7',
    textTone: 'light',
    baseStyle: {
      backgroundImage: 'linear-gradient(180deg, #E0F2FE 0%, #38BDF8 58%, #0284C7 100%)',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        <path
          d="M0 98 Q30 78 60 98 T120 98 V160 H0 Z"
          fill="#0369A1"
          fillOpacity="0.72"
        />
        <path
          d="M0 116 Q30 96 60 116 T120 116 V160 H0 Z"
          fill="#0C4A6E"
          fillOpacity="0.88"
        />
        <path
          d="M0 134 Q30 116 60 134 T120 134 V160 H0 Z"
          fill="#082F49"
        />
        <path
          d="M16 96 Q30 88 46 96"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeOpacity="0.85"
        />
        <path
          d="M68 114 Q84 106 102 114"
          fill="none"
          stroke="#E0F2FE"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeOpacity="0.8"
        />
      </svg>
    ),
  },
  {
    id: 'scene-desert-dunes',
    label: 'Sahara Dunes',
    category: 'Scenes',
    accentHex: '#C2410C',
    textTone: 'light',
    baseStyle: {
      backgroundImage: 'linear-gradient(180deg, #FEF08A 0%, #FB923C 58%, #EA580C 100%)',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        <circle cx="32" cy="36" r="14" fill="#FFFBEB" fillOpacity="0.92" />
        <path d="M0 104 Q38 82 82 104 T120 96 V160 H0 Z" fill="#C2410C" />
        <path d="M0 124 Q46 106 94 128 T120 122 V160 H0 Z" fill="#9A3412" />
        <path d="M0 142 Q34 130 78 144 T120 138 V160 H0 Z" fill="#7C2D12" />
      </svg>
    ),
  },
  {
    id: 'scene-botanical-leaves',
    label: 'Jungle Leaves',
    category: 'Scenes',
    accentHex: '#0F766E',
    textTone: 'light',
    baseStyle: {
      backgroundImage: 'linear-gradient(155deg, #134E4A 0%, #042F2E 100%)',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        <path d="M-6 156 Q22 92 74 72 Q52 126 -6 156 Z" fill="#34D399" />
        <path d="M-6 156 Q34 114 74 72" fill="none" stroke="#064E3B" strokeWidth="2.2" />
        <path d="M126 18 Q76 34 52 84 Q102 74 126 18 Z" fill="#A7F3D0" fillOpacity="0.9" />
        <path d="M126 18 Q88 52 52 84" fill="none" stroke="#0F766E" strokeWidth="2" />
        <path d="M124 162 Q86 112 66 96 Q76 140 124 162 Z" fill="#10B981" />
        <path d="M0 24 Q34 32 48 64 Q16 58 0 24 Z" fill="#6EE7B7" fillOpacity="0.72" />
      </svg>
    ),
  },
  {
    id: 'scene-sakura-blossom',
    label: 'Sakura Bloom',
    category: 'Scenes',
    accentHex: '#DB2777',
    textTone: 'dark',
    baseStyle: {
      backgroundImage: 'linear-gradient(180deg, #FCE7F3 0%, #FBCFE8 65%, #F9A8D4 100%)',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        <path d="M-4 58 Q38 42 74 52 T116 32" fill="none" stroke="#581C3E" strokeWidth="4.2" strokeLinecap="round" />
        <path d="M44 46 Q56 26 78 20" fill="none" stroke="#581C3E" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="34" cy="46" r="10" fill="#FFFFFF" fillOpacity="0.92" />
        <circle cx="34" cy="46" r="3" fill="#EC4899" />
        <circle cx="72" cy="52" r="12" fill="#FFF1F2" />
        <circle cx="72" cy="52" r="3.5" fill="#DB2777" />
        <circle cx="94" cy="36" r="9" fill="#FFFFFF" fillOpacity="0.92" />
        <circle cx="94" cy="36" r="2.5" fill="#EC4899" />
        <circle cx="62" cy="24" r="8" fill="#FFF1F2" />
        <circle cx="62" cy="24" r="2.2" fill="#DB2777" />
        <ellipse cx="26" cy="96" rx="4.5" ry="2.5" transform="rotate(-25 26 96)" fill="#FFFFFF" fillOpacity="0.9" />
        <ellipse cx="86" cy="94" rx="5" ry="2.6" transform="rotate(30 86 94)" fill="#FFF1F2" />
        <ellipse cx="52" cy="126" rx="4.5" ry="2.4" transform="rotate(-15 52 126)" fill="#FFFFFF" fillOpacity="0.88" />
        <ellipse cx="96" cy="134" rx="4" ry="2.2" transform="rotate(20 96 134)" fill="#F472B6" fillOpacity="0.8" />
      </svg>
    ),
  },
  {
    id: 'scene-lighthouse-bay',
    label: 'Red Lighthouse',
    category: 'Scenes',
    accentHex: '#B91C1C',
    textTone: 'light',
    baseStyle: {
      backgroundImage: 'linear-gradient(180deg, #312E81 0%, #6366F1 54%, #A5B4FC 100%)',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        {/* Beam of light */}
        <polygon points="62,48 124,26 124,68" fill="#FEF08A" fillOpacity="0.35" />
        {/* Sea & cliff */}
        <rect x="0" y="124" width="120" height="36" fill="#1E1B4B" />
        <path d="M10 132 Q42 108 86 128 L96 160 H0 Z" fill="#0F172A" />
        {/* Lighthouse tower */}
        <polygon points="50,52 70,52 76,120 44,120" fill="#FFFFFF" />
        <polygon points="48.5,68 71.5,68 73,82 47,82" fill="#DC2626" />
        <polygon points="46,96 74,96 75.5,110 44.5,110" fill="#DC2626" />
        <rect x="52" y="42" width="16" height="10" fill="#FEF08A" />
        <polygon points="48,42 60,30 72,42" fill="#DC2626" />
      </svg>
    ),
  },
  {
    id: 'scene-hot-air-balloons',
    label: 'Sky Balloons',
    category: 'Scenes',
    accentHex: '#0284C7',
    textTone: 'dark',
    baseStyle: {
      backgroundImage: 'linear-gradient(180deg, #7DD3FC 0%, #BAE6FD 58%, #F0F9FF 100%)',
    },
    renderOverlay: () => (
      <svg
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        {/* Fluffy clouds */}
        <circle cx="18" cy="132" r="22" fill="#FFFFFF" />
        <circle cx="46" cy="136" r="24" fill="#FFFFFF" />
        <circle cx="80" cy="134" r="22" fill="#FFFFFF" />
        <circle cx="106" cy="130" r="20" fill="#FFFFFF" />
        <rect x="0" y="136" width="120" height="24" fill="#FFFFFF" />
        {/* Large red/gold balloon */}
        <ellipse cx="44" cy="54" rx="20" ry="23" fill="#EF4444" />
        <ellipse cx="44" cy="54" rx="10" ry="23" fill="#FACC15" />
        <rect x="39" y="82" width="10" height="7" rx="1.5" fill="#78350F" />
        <line x1="39" y1="75" x2="40" y2="82" stroke="#78350F" strokeWidth="1.2" />
        <line x1="49" y1="75" x2="48" y2="82" stroke="#78350F" strokeWidth="1.2" />
        {/* Small teal/purple balloon */}
        <ellipse cx="90" cy="84" rx="13" ry="15" fill="#7C3AED" />
        <ellipse cx="90" cy="84" rx="6" ry="15" fill="#2DD4BF" />
        <rect x="87" y="102" width="6" height="5" rx="1" fill="#78350F" />
      </svg>
    ),
  },
];

const FALLBACK_COVERS_BY_COLOR: Record<string, string> = {
  emerald: 'geo-concentric-orbs',
  blue: 'pat-blueprint-grid',
  sky: 'scene-alpine-peaks',
  indigo: 'pat-stripes-indigo',
  violet: 'geo-diamond-mosaic',
  rose: 'pat-polka-coral',
  orange: 'scene-golden-sunset',
  amber: 'pat-chevron-amber',
  teal: 'grad-northern-aurora',
  slate: 'scene-starry-moon',
};

export function isCustomCoverDataUrl(coverId?: string | null): coverId is string {
  return Boolean(coverId && coverId.startsWith('data:image/'));
}

export function estimateDataUrlSizeKb(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const base64Len = commaIdx >= 0 ? dataUrl.length - commaIdx - 1 : dataUrl.length;
  const bytes = Math.floor((base64Len * 3) / 4);
  return Math.max(1, Math.round(bytes / 1024));
}

/**
 * Center-crops and compresses an uploaded image to a tiny 5:6 book cover
 * (240x288 WebP/JPEG, typically 8–20 KB) so storage stays lightweight.
 */
export async function compressCustomBookCover(
  file: File
): Promise<{ dataUrl: string; sizeKb: number }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read image file.'));
      el.src = objectUrl;
    });

    const targetW = 240;
    const targetH = 288; // exact 5:6 cover ratio
    const targetRatio = targetW / targetH;
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const srcRatio = srcW / srcH;

    let sx = 0;
    let sy = 0;
    let sw = srcW;
    let sh = srcH;
    if (srcRatio > targetRatio) {
      sw = Math.round(srcH * targetRatio);
      sx = Math.round((srcW - sw) / 2);
    } else if (srcRatio < targetRatio) {
      sh = Math.round(srcW / targetRatio);
      sy = Math.round((srcH - sh) / 2);
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);

    const encode = (mime: 'image/webp' | 'image/jpeg', q: number) =>
      canvas.toDataURL(mime, q);

    let dataUrl = encode('image/webp', 0.72);
    const useWebp = dataUrl.startsWith('data:image/webp');
    const mime: 'image/webp' | 'image/jpeg' = useWebp ? 'image/webp' : 'image/jpeg';
    if (!useWebp) {
      dataUrl = encode('image/jpeg', 0.72);
    }
    if (estimateDataUrlSizeKb(dataUrl) > 26) {
      dataUrl = encode(mime, 0.54);
    }
    if (estimateDataUrlSizeKb(dataUrl) > 36) {
      dataUrl = encode(mime, 0.42);
    }

    return {
      dataUrl,
      sizeKb: estimateDataUrlSizeKb(dataUrl),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function getNotebookCoverSpec(coverId?: string | null): NotebookCoverSpec | null {
  if (!coverId) return null;
  if (isCustomCoverDataUrl(coverId)) {
    return {
      id: coverId,
      label: 'Custom Photo',
      category: 'Scenes',
      accentHex: '#059669',
      textTone: 'light',
      baseStyle: { backgroundColor: '#1e293b' },
    };
  }
  return NOTEBOOK_COVER_CATALOG.find((c) => c.id === coverId) ?? null;
}

export function resolveNotebookCover(
  nb?: Pick<NotebookItem, 'coverId' | 'iconColor' | 'name' | 'id'> | null
): NotebookCoverSpec {
  if (nb?.coverId) {
    const exact = getNotebookCoverSpec(nb.coverId);
    if (exact) return exact;
  }
  if (nb?.iconColor && FALLBACK_COVERS_BY_COLOR[nb.iconColor]) {
    const mapped = getNotebookCoverSpec(FALLBACK_COVERS_BY_COLOR[nb.iconColor]);
    if (mapped) return mapped;
  }
  const seed = (nb?.id || nb?.name || 'general')
    .split('')
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return NOTEBOOK_COVER_CATALOG[seed % NOTEBOOK_COVER_CATALOG.length];
}

export const NOTEBOOK_COVER_PATTERNS: ReadonlyArray<{
  id: NotebookCoverPatternId;
  label: string;
}> = [
  { id: 'none', label: 'None' },
  { id: 'checks', label: 'Checks' },
  { id: 'waves', label: 'Waves' },
  { id: 'hearts', label: 'Hearts' },
  { id: 'stripes', label: 'Stripes' },
  { id: 'dots', label: 'Dots' },
];

export function NotebookCoverPatternOverlay({
  pattern,
  tone = 'light',
}: {
  pattern?: NotebookCoverPatternId | null;
  tone?: 'light' | 'dark';
}) {
  if (!pattern || pattern === 'none') return null;
  const ink = tone === 'dark' ? 'rgba(15,23,42,0.16)' : 'rgba(255,255,255,0.22)';
  const strokeHex = tone === 'dark' ? '#0f172a' : '#ffffff';
  const strokeOpacity = tone === 'dark' ? 0.2 : 0.28;

  if (pattern === 'checks') {
    return (
      <div
        aria-hidden="true"
        data-cover-pattern="checks"
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(${ink} 1px, transparent 1px), linear-gradient(90deg, ${ink} 1px, transparent 1px)`,
          backgroundSize: '12px 12px',
        }}
      />
    );
  }
  if (pattern === 'stripes') {
    return (
      <div
        aria-hidden="true"
        data-cover-pattern="stripes"
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: `repeating-linear-gradient(-45deg, ${ink} 0 4px, transparent 4px 10px)`,
        }}
      />
    );
  }
  if (pattern === 'dots') {
    return (
      <div
        aria-hidden="true"
        data-cover-pattern="dots"
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: `radial-gradient(${ink} 1.6px, transparent 1.6px)`,
          backgroundSize: '10px 10px',
        }}
      />
    );
  }
  if (pattern === 'waves') {
    const svgUri = `url("data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns='http://www.w3.org/2000/svg' width='24' height='14' viewBox='0 0 24 14'><path d='M0 7 Q6 1 12 7 T24 7' fill='none' stroke='${strokeHex}' stroke-opacity='${strokeOpacity}' stroke-width='1.5' stroke-linecap='round'/></svg>`
    )}")`;
    return (
      <div
        aria-hidden="true"
        data-cover-pattern="waves"
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: svgUri,
          backgroundSize: '24px 14px',
        }}
      />
    );
  }
  // hearts
  const heartsUri = `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 20 20'><path d='M10 14.5s-4.5-2.7-4.5-5.6a2.5 2.5 0 0 1 4.5-1.5 2.5 2.5 0 0 1 4.5 1.5c0 2.9-4.5 5.6-4.5 5.6z' fill='${strokeHex}' fill-opacity='${strokeOpacity}'/></svg>`
  )}")`;
  return (
    <div
      aria-hidden="true"
      data-cover-pattern="hearts"
      className="absolute inset-0 pointer-events-none"
      style={{
        backgroundImage: heartsUri,
        backgroundSize: '20px 20px',
      }}
    />
  );
}

interface NotebookCoverArtProps {
  coverId?: string | null;
  coverPattern?: NotebookCoverPatternId | null;
  notebook?: Pick<NotebookItem, 'coverId' | 'coverPattern' | 'iconColor' | 'name' | 'id'> | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'card';
  className?: string;
  showSpine?: boolean;
  children?: React.ReactNode;
}

const SIZE_CLASSES: Record<NonNullable<NotebookCoverArtProps['size']>, string> = {
  xs: 'w-[18px] h-[23px] rounded-[4px]',
  sm: 'w-6 h-8 rounded-[6px]',
  md: 'w-12 h-16 rounded-lg',
  lg: 'w-16 h-[86px] rounded-xl',
  card: 'w-full aspect-[5/6] rounded-xl',
};

export function NotebookCoverArt({
  coverId,
  coverPattern,
  notebook,
  size = 'card',
  className = '',
  children,
}: NotebookCoverArtProps) {
  const effectiveCoverId = coverId ?? notebook?.coverId ?? null;
  const effectivePattern =
    coverPattern !== undefined ? coverPattern : (notebook?.coverPattern ?? 'none');
  const customImageSrc = isCustomCoverDataUrl(effectiveCoverId)
    ? effectiveCoverId
    : null;
  const spec = coverId
    ? getNotebookCoverSpec(coverId) ?? resolveNotebookCover(notebook)
    : resolveNotebookCover(notebook);

  return (
    <div
      className={`relative overflow-hidden select-none shrink-0 ring-1 ring-inset ring-black/10 dark:ring-white/10 ${SIZE_CLASSES[size]} ${className}`}
      style={customImageSrc ? { backgroundColor: '#1e293b' } : spec.baseStyle}
    >
      {customImageSrc ? (
        <img
          src={customImageSrc}
          alt=""
          draggable={false}
          loading="eager"
          decoding={isImageCachedSync(customImageSrc) ? 'sync' : 'async'}
          onLoad={() => markImageCached(customImageSrc)}
          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
        />
      ) : (
        spec.renderOverlay && (
          <div className="absolute inset-0 pointer-events-none">
            {spec.renderOverlay()}
          </div>
        )
      )}

      {effectivePattern && effectivePattern !== 'none' && (
        <NotebookCoverPatternOverlay
          pattern={effectivePattern}
          tone={customImageSrc ? 'light' : spec.textTone}
        />
      )}

      {children}
    </div>
  );
}
