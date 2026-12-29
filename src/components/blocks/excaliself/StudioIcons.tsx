import React from 'react';
import type { ExcaliTool } from './types';

interface IconProps {
  className?: string;
}

/**
 * Selection Mode Icons (Rectangular Pointer, Free-Form Lasso, Magic Wand)
 */
export function SelectionToolIcon({
  mode,
  className = 'w-3.5 h-3.5',
}: {
  mode: 'select' | 'select_lasso' | 'select_wand' | 'free_select';
  className?: string;
}) {
  if (mode === 'free_select') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
        <path d="M5 10c0-4 3.5-6.5 7.5-6s6.5 3.2 6 7c-.4 3.2-2.6 5.5-5.5 6" strokeDasharray="2.5 2.5" />
        <path d="M4.5 14.5 10 19m-5.5 0L10 14.5" strokeWidth="1.8" />
        <circle cx="5.5" cy="14" r="1.5" />
        <circle cx="5.5" cy="19.5" r="1.5" />
      </svg>
    );
  }
  if (mode === 'select_lasso') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
        <ellipse cx="12" cy="10" rx="8.5" ry="6" strokeDasharray="3 2.5" />
        <path d="M9.5 16c-1 2.2-1 4.2.5 5.2 1.2.8 3-.2 2.5-1.8-.3-1-1.6-1-2.5-.2" />
      </svg>
    );
  }
  if (mode === 'select_wand') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
        <path d="m15 4-1 2m4-1-1 2M20 9l-2 1M11 3l.5 2M14.5 9.5 4 20l1.5 1.5L16 11l-1.5-1.5Z" />
        <path d="M16 4l4 4" strokeWidth="1.4" opacity="0.7" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="m4 3 6.2 15.2 2.2-5.4 5.4-2.2L4 3Z" />
      <rect x="13" y="13" width="8" height="8" rx="1" strokeDasharray="2.5 2" strokeWidth="1.6" />
    </svg>
  );
}

/**
 * Symmetry / Mandala Dock Icon
 */
export function SymmetryToolIcon({ className = 'w-3.5 h-3.5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M12 2.5v19" strokeDasharray="2.5 2" />
      <path d="M9 5.5 3.5 12 9 18.5Z" />
      <path d="M15 5.5 20.5 12 15 18.5Z" />
    </svg>
  );
}

/**
 * Photoshop-style Overlapping Foreground (Stroke) & Background (Fill) Color Swatches Icon
 */
export function PhotoshopColorToolIcon({
  strokeColor = '#1e1e1e',
  bgColor = 'transparent',
  className = 'w-4 h-4',
}: {
  strokeColor?: string;
  bgColor?: string;
  className?: string;
}) {
  const fillDisplay = bgColor === 'transparent' ? '#ffffff' : bgColor;
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      {/* Background / Fill swatch (bottom-right) */}
      <rect
        x="9.5"
        y="9.5"
        width="11.5"
        height="11.5"
        rx="2.5"
        fill={fillDisplay}
        stroke="currentColor"
        strokeWidth="1.6"
      />
      {bgColor === 'transparent' && (
        <path d="M11 19.5 19.5 11" stroke="#ef4444" strokeWidth="1.5" strokeLinecap="round" />
      )}
      {/* Foreground / Stroke swatch (top-left) */}
      <rect
        x="3"
        y="3"
        width="11.5"
        height="11.5"
        rx="2.5"
        fill={strokeColor}
        stroke="currentColor"
        strokeWidth="1.6"
      />
      {/* Swap double-arrow corner hint */}
      <path
        d="M17.5 4.2h2.3v2.3M19.8 4.2 16.5 7.5"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Bespoke Studio Brush & Paint Icons (modeled after Krita, Photoshop, MS Paint & Procreate)
 */
export function PaintToolIcon({
  tool,
  className = 'w-3.5 h-3.5',
}: {
  tool: ExcaliTool;
  className?: string;
}) {
  switch (tool) {
    case 'pen_fine':
      // Architectural Fineliner / Micron 0.3mm needle-tip pen
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M10 14 4 20" strokeWidth="1.6" />
          <path d="m9 11 4 4-3 1.5-2.5-2.5L9 11Z" />
          <path d="m12 8 4 4-3 3-4-4 3-3Z" />
          <path d="m14 6 5-3 2 2-3 5-4-4Z" />
        </svg>
      );
    case 'fountain_pen':
      // Classic Photoshop/Illustrator split fountain pen nib
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M12 2 7 12.5 9.5 18h5L17 12.5 12 2Z" />
          <path d="M12 2v7.5" />
          <circle cx="12" cy="11" r="1.3" fill="currentColor" stroke="none" />
          <path d="M8.5 18h7v3.5h-7Z" />
        </svg>
      );
    case 'ballpoint':
      // Sleek click ballpoint pen with pocket clip
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="m17.5 3.5 3 3-11 11-4.5 1.5 1.5-4.5 11-11Z" />
          <path d="m15 6 3 3" />
          <path d="M19 2.5 21.5 5" />
          <path d="m12 4-4.5 4.5" strokeWidth="1.5" />
        </svg>
      );
    case 'brush_pen':
      // Expressive tapered Pentel/Sumi brush pen
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M16.5 3.5 20.5 7.5 12 16l-4-4 8.5-8.5Z" />
          <path d="M8 12c-3 1.5-4.5 5-4 8.5 3.5.5 7-1 8.5-4L8 12Z" fill="currentColor" opacity="0.25" />
          <path d="M8 12c-3 1.5-4.5 5-4 8.5 3.5.5 7-1 8.5-4" />
        </svg>
      );
    case 'pencil_hb':
      // Fine drafting mechanical HB pencil
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="m16 4 4 4L8.5 19.5 4 20l.5-4.5L16 4Z" />
          <path d="m18 2 4 4" />
          <path d="M14 6l4 4" />
          <path d="m4.5 15.5 4 4" strokeWidth="1.4" />
        </svg>
      );
    case 'pencil_2b':
      // Tilted wooden 2B graphite pencil
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M16.5 3.5a2.5 2.5 0 0 1 3.5 3.5L7.5 19.5 3 21l1.5-4.5Z" />
          <path d="m14 6 3.5 3.5" />
          <path d="m4.5 16.5 3 3" />
          <path d="M11 20.5h9" strokeWidth="1.4" strokeDasharray="1.5 2.5" opacity="0.7" />
        </svg>
      );
    case 'pencil_6b':
      // Soft dark 6B artist shading pencil with smudge facet
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="m15.5 3.5 5 5L8 21H3v-5L15.5 3.5Z" />
          <path d="m5 19 3.5 2" strokeWidth="2.8" />
          <path d="m13 6 5 5" />
          <path d="M10 21h10" strokeWidth="2.6" opacity="0.45" />
        </svg>
      );
    case 'marker':
      // Felt chisel-tip art marker
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="m16 3 5 5-9.5 9.5-5-5L16 3Z" />
          <path d="m6.5 12.5-3 5.5 2.5 2.5 5.5-3" />
          <path d="m13 6 5 5" />
        </svg>
      );
    case 'dry_brush':
      // Fan/bristle flat dry brush
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M4 13h16l-1.5-4.5h-13L4 13Z" />
          <path d="M9.5 8.5V4a2.5 2.5 0 0 1 5 0v4.5" />
          <path d="M5 13v6.5M8 13v5M11 13v7M14 13v5.5M17 13v6.5M19.5 13v4.5" strokeWidth="1.5" />
        </svg>
      );
    case 'crayon':
      // Paper-wrapped wax crayon
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="m17.5 3 3.5 3.5-2.5 2.5-3.5-3.5L17.5 3Z" />
          <path d="m15 5.5 3.5 3.5-9.5 9.5L4 20l1.5-5 9.5-9.5Z" />
          <path d="m12 8.5 3.5 3.5" />
          <path d="m8 12.5 3.5 3.5" />
        </svg>
      );
    case 'neon_glow':
      // Glowing outer-glow wand/tube
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M4 17c3.5-7 6-7 8-2s4.5 5 8-5" strokeWidth="2.3" />
          <path d="M4 17c3.5-7 6-7 8-2s4.5 5 8-5" strokeWidth="5.2" opacity="0.24" />
          <circle cx="19" cy="5.5" r="1.4" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'freedraw':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
          <path d="m14 6 4 4" />
        </svg>
      );
    case 'calligraphy':
      // Chiseled flat fountain nib
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="m12 19 7-7 3 3-7 7-3-3z" />
          <path d="m18 13-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
          <path d="m2 2 7.586 7.586" />
          <circle cx="11" cy="11" r="1.5" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'watercolor':
      // Soft wet round brush + translucent glaze drop
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M12 2.5C9.2 6.2 6 9.8 6 13.5a6 6 0 0 0 12 0c0-3.7-3.2-7.3-6-11Z" />
          <path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5" opacity="0.7" />
          <circle cx="18.5" cy="6.5" r="1.5" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'oil_paint':
      // Impasto palette knife + thick oil ridge smear
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="m14.5 4.5 5 5-8.5 8.5c-1.5 1.5-4 1.5-5.5 0l-.5-.5 9.5-13Z" />
          <path d="m17 7 3-3" />
          <path d="M3.5 20.5c2.2 0 4.5-.8 6.5-.8s3 .8 5.5.8" strokeWidth="2.4" />
          <path d="M10.5 10.5 14 14" strokeWidth="1.4" opacity="0.7" />
        </svg>
      );
    case 'palette_knife':
      // Cranked metal oil palette knife
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M3 20c3-1 6-4 8-7l2-2-3-3-2 2c-3 2-5 5-5 10Z" fill="currentColor" opacity="0.2" />
          <path d="M3 20c3-1 6-4 8-7l2-2-3-3-2 2c-3 2-5 5-5 10Z" />
          <path d="m13 11 2.5-2.5 5-4.5-1.5-1.5-4.5 5" />
        </svg>
      );
    case 'charcoal':
      // Textured pastel/charcoal stick + rough grain
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="m15.5 3.5 5 5L8 21H3v-5L15.5 3.5Z" />
          <path d="m12.5 6.5 5 5" />
          <circle cx="15" cy="19" r="1" fill="currentColor" stroke="none" />
          <circle cx="19" cy="17" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="18" cy="21" r="0.9" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'airbrush':
      // Classic Photoshop/Krita airbrush atomizer nozzle + mist spray
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M11 10h8l2 3v3h-9l-1-6Z" />
          <path d="M13 10V7.5a1.5 1.5 0 0 1 3 0V10" />
          <path d="M14 16v3.5a2 2 0 0 0 4 0V16" />
          <circle cx="7" cy="11.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="4.5" cy="9.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="4" cy="13" r="1.1" fill="currentColor" stroke="none" />
          <circle cx="6.5" cy="15" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="2.5" cy="11" r="0.8" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'spray_can':
      // MS Paint aerosol spray can + mist cone
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <rect x="11" y="9" width="9" height="12" rx="1.8" />
          <path d="M13.5 9V6.5h4V9" />
          <path d="M14.5 6.5V5h2v1.5" />
          <circle cx="7" cy="6" r="1" fill="currentColor" stroke="none" />
          <circle cx="4" cy="4.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="4" cy="8.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="8" cy="9" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="2.5" cy="6.5" r="0.9" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'spatter_brush':
      // Photoshop Spatter bristle scatter droplets
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
          <circle cx="9" cy="13" r="2.8" />
          <circle cx="15.5" cy="9.5" r="2.1" />
          <circle cx="5.5" cy="7.5" r="1.4" />
          <circle cx="17.5" cy="16.5" r="1.7" />
          <circle cx="11.5" cy="19" r="1.3" />
          <circle cx="19" cy="5.5" r="1.2" />
          <circle cx="4.5" cy="17" r="1.1" />
          <circle cx="12.5" cy="5" r="1" />
        </svg>
      );
    case 'pixel_brush':
      // Crisp 1-Bit pixel-art stair blocks
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
          <rect x="4" y="15" width="4" height="4" rx="0.5" />
          <rect x="8" y="11" width="4" height="4" rx="0.5" />
          <rect x="12" y="7" width="4" height="4" rx="0.5" />
          <rect x="16" y="3" width="4" height="4" rx="0.5" />
          <rect x="12" y="15" width="4" height="4" rx="0.5" opacity="0.45" />
          <rect x="4" y="7" width="4" height="4" rx="0.5" opacity="0.45" />
        </svg>
      );
    case 'smudge_blend':
      // Paper blending stump (tortillon) + soft smudge smear
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="m17.5 3.5 3 3-9.5 11.5-5 2 2-5L17.5 3.5Z" />
          <path d="M5.5 19.5c3.5 1.5 7 1.5 12-.5" opacity="0.55" strokeDasharray="2 2" />
          <path d="M13 8.5 16 11.5" strokeWidth="1.4" />
        </svg>
      );
    case 'ink_splatter':
      // Central ink blot + satellite splatter drops
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
          <path d="M12 7c2.8 0 4.5 1.7 4.7 4.2.2 2.6-1.4 4.8-4.2 5-2.7.2-5-1.5-5.1-4.3C7.3 9 9.3 7 12 7Z" />
          <circle cx="5.5" cy="6" r="1.7" />
          <circle cx="19" cy="6.5" r="1.4" />
          <circle cx="19.5" cy="17.5" r="1.9" />
          <circle cx="5" cy="17" r="1.2" />
          <circle cx="12" cy="3.2" r="1.1" />
        </svg>
      );
    case 'highlighter':
      // Beveled chisel highlighter marker
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="m9 11-6 6v3h9l3-3" />
          <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" />
          <path d="M4 21h16" strokeWidth="2.4" opacity="0.65" />
        </svg>
      );
    case 'stipple':
      // Cluster of crisp stipple dots
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
          <circle cx="12" cy="12" r="2.2" />
          <circle cx="6.5" cy="8.5" r="1.6" />
          <circle cx="17.5" cy="8" r="1.5" />
          <circle cx="7" cy="16.5" r="1.7" />
          <circle cx="17" cy="16.5" r="1.6" />
          <circle cx="12" cy="5" r="1.3" />
          <circle cx="12" cy="19" r="1.3" />
          <circle cx="4" cy="12.5" r="1.1" />
          <circle cx="20" cy="12.5" r="1.1" />
        </svg>
      );
    case 'tape':
      // Study masking tape strip with serrated edges
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M4 9.5 6 7h12l2 2.5-2 2.5 2 2.5-2 2.5H6l-2-2.5 2-2.5-2-2.5Z" />
          <path d="M8.5 12h7" strokeDasharray="2 2.5" />
        </svg>
      );
    case 'bucket':
      // Paint bucket pouring drop
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="m19 11-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2c.8.8 2 .8 2.8 0L19 11Z" />
          <path d="m5 2 5 5" />
          <path d="M2 13h15" />
          <path d="M20.5 16c-1.3 1.7-2 2.8-2 3.8a2 2 0 0 0 4 0c0-1-.7-2.1-2-3.8Z" fill="currentColor" />
        </svg>
      );
    case 'eyedropper':
      // Eyedropper pipette
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="m2 22 1-1h3l9-9" />
          <path d="M3 21v-3l9-9" />
          <path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z" />
        </svg>
      );
    case 'eraser':
      // Two-tone rubber eraser
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21" />
          <path d="M22 21H7" />
          <path d="m5 11 9 9" />
        </svg>
      );
    case 'laser':
      // Laser pointer wand + glowing beam + burst dot
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="m3 21 7.5-7.5" strokeWidth="2.6" />
          <path d="m10.5 13.5 5.5-5.5" strokeDasharray="2 2" />
          <circle cx="18" cy="6" r="2.2" fill="currentColor" stroke="none" />
          <path d="M18 1.5v2M18 8.5v2M13.5 6h2M20.5 6h2" strokeWidth="1.6" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <circle cx="12" cy="12" r="8" />
        </svg>
      );
  }
}

/**
 * Live Photoshop-style brush stroke specimen preview rendered right inside each brush selector pill
 */
export function BrushStrokeVisualSvg({
  tool,
  className = 'w-full h-3.5',
}: {
  tool: ExcaliTool;
  className?: string;
}) {
  const wave = 'M 3 8 C 12 2, 22 14, 34 8 C 46 2, 56 13, 69 7';
  const renderSpecimen = () => {
    switch (tool) {
      case 'freedraw':
        return <path d={wave} strokeWidth="2" strokeLinecap="round" />;
      case 'pen_fine':
        return <path d={wave} strokeWidth="0.95" strokeLinecap="round" />;
      case 'fountain_pen':
        return (
          <>
            <path d="M 3 8.5 C 12 2.5, 22 13.5, 34 8" strokeWidth="1.1" strokeLinecap="round" />
            <path d="M 14 5.5 C 22 13, 30 9.5, 42 5.2" strokeWidth="2.8" strokeLinecap="round" />
            <path d="M 42 5.2 C 52 3, 60 11, 69 7" strokeWidth="1.3" strokeLinecap="round" />
          </>
        );
      case 'ballpoint':
        return <path d={wave} strokeWidth="1.45" strokeLinecap="round" opacity="0.88" />;
      case 'brush_pen':
        return (
          <>
            <path d="M 3 9 C 11 2, 19 13, 28 8" strokeWidth="1.3" strokeLinecap="round" />
            <path d="M 27 8 C 36 3, 44 13, 53 8" strokeWidth="4.2" strokeLinecap="round" />
            <path d="M 52 8 C 58 5, 63 8, 69 6.5" strokeWidth="1.1" strokeLinecap="round" />
          </>
        );
      case 'pencil_hb':
        return <path d={wave} strokeWidth="1" strokeLinecap="round" strokeDasharray="3 0.7 1.5 0.6" opacity="0.6" />;
      case 'pencil_2b':
        return (
          <>
            <path d={wave} strokeWidth="1.4" strokeLinecap="round" opacity="0.72" />
            <path d="M 4 9 C 14 3.2, 23 14.5, 35 8.5 C 47 3, 57 13.5, 68 7.6" strokeWidth="1.1" strokeDasharray="1.5 1.2" opacity="0.45" />
          </>
        );
      case 'pencil_6b':
        return (
          <>
            <path d={wave} strokeWidth="3.2" strokeLinecap="round" opacity="0.82" />
            <path d="M 4 9.5 C 14 3.5, 24 14.5, 36 8.8 C 48 3.5, 58 14, 68 8" strokeWidth="2" strokeDasharray="1.2 1.1" opacity="0.55" />
          </>
        );
      case 'calligraphy':
        return (
          <>
            <path d="M 3 9 C 12 1, 20 13, 33 7.5" strokeWidth="3.6" strokeLinecap="butt" />
            <path d="M 33 7.5 C 43 3, 53 12, 69 7" strokeWidth="1.2" strokeLinecap="butt" />
          </>
        );
      case 'marker':
        return (
          <>
            <path d={wave} strokeWidth="5.2" strokeLinecap="square" opacity="0.38" />
            <path d="M 6 6.5 L 66 7.5" strokeWidth="2" strokeLinecap="square" opacity="0.22" />
          </>
        );
      case 'dry_brush':
        return (
          <>
            <path d="M 3 6.5 C 13 1.5, 24 12, 36 6 C 48 1, 58 11, 69 5.5" strokeWidth="0.9" strokeDasharray="7 2 4 1.5" />
            <path d={wave} strokeWidth="1.2" strokeDasharray="9 1.5 5 2" />
            <path d="M 3 9.8 C 12 4.2, 23 15.2, 35 9.8 C 47 4.2, 56 14, 69 8.8" strokeWidth="0.9" strokeDasharray="5 2.5 6 1" opacity="0.75" />
          </>
        );
      case 'watercolor':
        return (
          <>
            <path d={wave} strokeWidth="6.5" strokeLinecap="round" opacity="0.18" />
            <path d={wave} strokeWidth="4" strokeLinecap="round" opacity="0.28" />
            <path d={wave} strokeWidth="2" strokeLinecap="round" opacity="0.4" />
          </>
        );
      case 'oil_paint':
        return (
          <>
            <path d={wave} strokeWidth="5.2" strokeLinecap="round" opacity="0.32" transform="translate(0.7,0.8)" />
            <path d={wave} strokeWidth="4.4" strokeLinecap="round" />
            <path d={wave} strokeWidth="1.2" stroke="#ffffff" strokeLinecap="round" opacity="0.65" transform="translate(-0.5,-0.5)" />
          </>
        );
      case 'palette_knife':
        return (
          <>
            <path d="M 5 10 C 16 3, 34 12, 67 6" strokeWidth="5.8" strokeLinecap="butt" opacity="0.88" />
            <path d="M 5 7.6 C 16 0.6, 34 9.6, 67 3.6" strokeWidth="1.2" strokeLinecap="butt" opacity="0.5" />
          </>
        );
      case 'charcoal':
        return (
          <>
            <path d={wave} strokeWidth="3.2" strokeDasharray="1.6 1.3 0.9 1.4" strokeLinecap="round" opacity="0.82" />
            <path d="M 4 9.2 C 13 3.5, 24 15, 36 9.2 C 48 3.5, 58 14, 68 8" strokeWidth="2.1" strokeDasharray="1 1.8" opacity="0.55" />
          </>
        );
      case 'airbrush':
        return (
          <>
            <path d={wave} strokeWidth="6.8" strokeLinecap="round" opacity="0.14" />
            <path d={wave} strokeWidth="4" strokeLinecap="round" opacity="0.25" />
            <path d={wave} strokeWidth="1.8" strokeLinecap="round" opacity="0.45" />
          </>
        );
      case 'spray_can':
        return (
          <g fill="currentColor" stroke="none">
            {[7, 11, 15, 19, 23, 27, 31, 35, 39, 43, 47, 51, 55, 59, 63].map((x, idx) => (
              <React.Fragment key={x}>
                <circle cx={x} cy={8 + Math.sin(idx * 0.7) * 3} r="0.95" opacity="0.8" />
                <circle cx={x + 1.5} cy={5.5 + Math.cos(idx) * 2.5} r="0.7" opacity="0.5" />
                <circle cx={x - 1} cy={11 + Math.sin(idx * 1.3) * 2} r="0.75" opacity="0.45" />
              </React.Fragment>
            ))}
          </g>
        );
      case 'spatter_brush':
        return (
          <g fill="currentColor" stroke="none">
            <circle cx="8" cy="8" r="2.1" />
            <circle cx="16" cy="5.5" r="1.4" />
            <circle cx="24" cy="10.5" r="2.3" />
            <circle cx="33" cy="6.5" r="1.6" />
            <circle cx="42" cy="9.5" r="2.4" />
            <circle cx="51" cy="5.2" r="1.5" />
            <circle cx="60" cy="9.5" r="2.2" />
            <circle cx="13" cy="12" r="0.9" />
            <circle cx="29" cy="12.5" r="1" />
            <circle cx="47" cy="12.2" r="0.9" />
            <circle cx="66" cy="6.2" r="1.1" />
          </g>
        );
      case 'crayon':
        return (
          <>
            <path d={wave} strokeWidth="3.4" strokeDasharray="2.2 1.1 1.4 0.8" strokeLinecap="round" opacity="0.85" />
            <path d="M 5 7 C 14 2, 24 12.5, 36 7 C 48 2, 57 12, 67 6.5" strokeWidth="1.8" strokeDasharray="1.2 1.7" opacity="0.55" />
          </>
        );
      case 'neon_glow':
        return (
          <>
            <path d={wave} strokeWidth="6.5" strokeLinecap="round" opacity="0.24" />
            <path d={wave} strokeWidth="3.8" strokeLinecap="round" opacity="0.55" />
            <path d={wave} strokeWidth="1.3" stroke="#ffffff" strokeLinecap="round" />
          </>
        );
      case 'pixel_brush':
        return (
          <g fill="currentColor" stroke="none">
            <rect x="4" y="7" width="3" height="3" />
            <rect x="7" y="4" width="3" height="3" />
            <rect x="10" y="4" width="3" height="3" />
            <rect x="13" y="7" width="3" height="3" />
            <rect x="16" y="10" width="3" height="3" />
            <rect x="19" y="10" width="3" height="3" />
            <rect x="22" y="7" width="3" height="3" />
            <rect x="25" y="4" width="3" height="3" />
            <rect x="28" y="4" width="3" height="3" />
            <rect x="31" y="7" width="3" height="3" />
            <rect x="34" y="10" width="3" height="3" />
            <rect x="37" y="10" width="3" height="3" />
            <rect x="40" y="7" width="3" height="3" />
            <rect x="43" y="4" width="3" height="3" />
            <rect x="46" y="4" width="3" height="3" />
            <rect x="49" y="7" width="3" height="3" />
            <rect x="52" y="10" width="3" height="3" />
            <rect x="55" y="7" width="3" height="3" />
            <rect x="58" y="4" width="3" height="3" />
            <rect x="61" y="4" width="3" height="3" />
            <rect x="64" y="7" width="3" height="3" />
          </g>
        );
      case 'smudge_blend':
        return (
          <>
            <path d="M 4 8 H 36" strokeWidth="4.8" strokeLinecap="round" opacity="0.45" />
            <path d="M 28 8 H 54" strokeWidth="4" strokeLinecap="round" opacity="0.25" />
            <path d="M 46 8 H 68" strokeWidth="3.2" strokeLinecap="round" opacity="0.12" />
          </>
        );
      case 'ink_splatter':
        return (
          <g fill="currentColor" stroke="none">
            <path d={wave} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
            <circle cx="11" cy="4.2" r="1.2" />
            <circle cx="24" cy="12.5" r="1.4" />
            <circle cx="38" cy="4.8" r="1.1" />
            <circle cx="51" cy="12.2" r="1.5" />
            <circle cx="62" cy="4.2" r="1.1" />
            <circle cx="29" cy="3.8" r="0.8" />
          </g>
        );
      case 'highlighter':
        return <path d="M 4 8 L 68 8" strokeWidth="6.2" strokeLinecap="butt" opacity="0.38" />;
      case 'stipple':
        return (
          <g fill="currentColor" stroke="none">
            {[6, 11, 16, 21, 26, 31, 36, 41, 46, 51, 56, 61, 66].map((x, idx) => (
              <circle
                key={x}
                cx={x}
                cy={8 + Math.sin(idx * 0.9) * 3.5}
                r={idx % 2 === 0 ? 1.35 : 1.05}
              />
            ))}
          </g>
        );
      case 'tape':
        return (
          <>
            <path d="M 4 8 H 68" strokeWidth="6.5" strokeLinecap="butt" opacity="0.45" />
            <path d="M 6 8 H 66" strokeWidth="1.3" strokeDasharray="3 3" />
          </>
        );
      default:
        return <path d={wave} strokeWidth="2" strokeLinecap="round" />;
    }
  };

  return (
    <svg viewBox="0 0 72 16" fill="none" stroke="currentColor" className={className}>
      {renderSpecimen()}
    </svg>
  );
}

export type ShapeVariantRoughness = 0 | 1 | 2;

/**
 * Renders an authentic Crisp (0), Sketch (1), or Wild (2) mini vector preview for any shape/curve tool
 */
export function ShapeVariantPreviewSvg({
  shapeId,
  roughness,
  className = 'w-8 h-5',
}: {
  shapeId: ExcaliTool;
  roughness: ShapeVariantRoughness;
  className?: string;
}) {
  const sw = roughness === 0 ? 1.7 : roughness === 1 ? 1.65 : 1.55;

  const renderCrisp = () => {
    switch (shapeId) {
      case 'line':
        return <line x1="5" y1="12" x2="31" y2="12" strokeWidth={sw} strokeLinecap="round" />;
      case 'arrow':
        return (
          <>
            <line x1="5" y1="12" x2="29" y2="12" strokeWidth={sw} strokeLinecap="round" />
            <polyline points="24,7 30,12 24,17" fill="none" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
          </>
        );
      case 'double_arrow':
        return (
          <>
            <line x1="7" y1="12" x2="29" y2="12" strokeWidth={sw} strokeLinecap="round" />
            <polyline points="11,8 6,12 11,16" fill="none" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
            <polyline points="25,8 30,12 25,16" fill="none" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
          </>
        );
      case 'curve':
        return <path d="M 5 17 Q 18 2 31 17" fill="none" strokeWidth={sw} strokeLinecap="round" />;
      case 's_curve':
        return <path d="M 5 18 C 14 2, 22 22, 31 6" fill="none" strokeWidth={sw} strokeLinecap="round" />;
      case 'step_line':
        return <polyline points="5,18 18,18 18,6 31,6" fill="none" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />;
      case 'rectangle':
        return <rect x="6" y="4" width="24" height="16" strokeWidth={sw} />;
      case 'rounded_rect':
        return <rect x="6" y="4" width="24" height="16" rx="4.5" strokeWidth={sw} />;
      case 'diamond':
        return <polygon points="18,3 31,12 18,21 5,12" strokeWidth={sw} strokeLinejoin="round" />;
      case 'ellipse':
        return <ellipse cx="18" cy="12" rx="12.5" ry="8" strokeWidth={sw} />;
      case 'triangle':
        return <polygon points="18,3.5 30,20.5 6,20.5" strokeWidth={sw} strokeLinejoin="round" />;
      case 'right_triangle':
        return <polygon points="7,4 29,20 7,20" strokeWidth={sw} strokeLinejoin="round" />;
      case 'pentagon':
        return <polygon points="18,3 30,10 25,21 11,21 6,10" strokeWidth={sw} strokeLinejoin="round" />;
      case 'hexagon':
        return <polygon points="11,4 25,4 31,12 25,20 11,20 5,12" strokeWidth={sw} strokeLinejoin="round" />;
      case 'octagon':
        return <polygon points="12,3.5 24,3.5 30,8.5 30,15.5 24,20.5 12,20.5 6,15.5 6,8.5" strokeWidth={sw} strokeLinejoin="round" />;
      case 'star':
        return <polygon points="18,2.5 20.9,8.8 27.8,9.6 22.6,14.2 24,21 18,17.5 12,21 13.4,14.2 8.2,9.6 15.1,8.8" strokeWidth={sw} strokeLinejoin="round" />;
      case 'cross_plus':
        return <polygon points="14,3.5 22,3.5 22,9 28,9 28,15 22,15 22,20.5 14,20.5 14,15 8,15 8,9 14,9" strokeWidth={sw} strokeLinejoin="round" />;
      case 'parallelogram':
        return <polygon points="11,4.5 31,4.5 25,19.5 5,19.5" strokeWidth={sw} strokeLinejoin="round" />;
      case 'cylinder':
        return (
          <>
            <ellipse cx="18" cy="6.5" rx="11" ry="3" strokeWidth={sw} />
            <path d="M 7 6.5 V 17.5 A 11 3 0 0 0 29 17.5 V 6.5" strokeWidth={sw} />
          </>
        );
      case 'cloud':
        return <path d="M 10 18.5 H 26.5 A 4 4 0 0 0 27 10.6 A 5.5 5.5 0 0 0 16.5 7.2 A 4.5 4.5 0 0 0 9.5 11 A 3.8 3.8 0 0 0 10 18.5 Z" strokeWidth={sw} strokeLinejoin="round" />;
      case 'document_box':
        return <path d="M 7 4 H 29 V 18 Q 23.5 15 18 18 Q 12.5 21 7 18 Z" strokeWidth={sw} strokeLinejoin="round" />;
      case 'callout_bubble':
        return <polygon points="6,4 30,4 30,16 17,16 11,21 12.5,16 6,16" strokeWidth={sw} strokeLinejoin="round" />;
      case 'wavy_line':
        return (
          <path
            d="M 4 12 Q 7.5 6, 11 12 T 18 12 T 25 12 T 32 12"
            fill="none"
            strokeWidth={sw}
            strokeLinecap="round"
          />
        );
      case 'graph_axes':
        return (
          <>
            <line x1="18" y1="3" x2="18" y2="21" strokeWidth={sw} strokeLinecap="round" />
            <line x1="5" y1="12" x2="31" y2="12" strokeWidth={sw} strokeLinecap="round" />
            <polyline points="15.5,5.5 18,3 20.5,5.5" fill="none" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
            <polyline points="28.5,9.5 31,12 28.5,14.5" fill="none" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
            <line x1="10" y1="10.5" x2="10" y2="13.5" strokeWidth="1.2" />
            <line x1="25" y1="10.5" x2="25" y2="13.5" strokeWidth="1.2" />
          </>
        );
      case 'cube_3d':
        return (
          <>
            <rect x="7" y="8" width="14" height="12" strokeWidth={sw} strokeLinejoin="round" />
            <polyline points="7,8 13,4 27,4 21,8" fill="none" strokeWidth={sw} strokeLinejoin="round" />
            <polyline points="27,4 27,16 21,20" fill="none" strokeWidth={sw} strokeLinejoin="round" />
          </>
        );
      case 'sphere_3d':
        return (
          <>
            <circle cx="18" cy="12" r="8.5" strokeWidth={sw} />
            <ellipse cx="18" cy="12" rx="8.5" ry="3" strokeWidth="1.2" />
            <ellipse cx="18" cy="12" rx="3.2" ry="8.5" strokeWidth="1.1" strokeDasharray="2.5 2" />
          </>
        );
      case 'cone_3d':
        return (
          <>
            <path d="M 18 3.5 L 9 18 A 9 2.8 0 0 0 27 18 Z" strokeWidth={sw} strokeLinejoin="round" />
            <path d="M 9 18 A 9 2.8 0 0 1 27 18" strokeWidth="1.1" strokeDasharray="2.5 2" />
          </>
        );
      case 'pyramid_3d':
        return (
          <>
            <polygon points="18,3.5 7,17.5 19,20.5 29,16" strokeWidth={sw} strokeLinejoin="round" />
            <line x1="18" y1="3.5" x2="19" y2="20.5" strokeWidth={sw} />
            <line x1="7" y1="17.5" x2="29" y2="16" strokeWidth="1" strokeDasharray="2 2" opacity="0.6" />
          </>
        );
      case 'hemisphere_top':
        return (
          <>
            <path d="M 7 15 A 11 10 0 0 1 29 15" strokeWidth={sw} strokeLinejoin="round" />
            <path d="M 7 15 A 11 3.4 0 0 0 29 15" strokeWidth={sw} />
            <path d="M 7 15 A 11 3.4 0 0 1 29 15" strokeWidth="1.1" strokeDasharray="2.5 2" opacity="0.65" />
          </>
        );
      case 'hemisphere_bottom':
        return (
          <>
            <path d="M 7 9 A 11 10 0 0 0 29 9" strokeWidth={sw} strokeLinejoin="round" />
            <path d="M 7 9 A 11 3.4 0 0 0 29 9" strokeWidth={sw} />
            <path d="M 7 9 A 11 3.4 0 0 1 29 9" strokeWidth="1.1" strokeDasharray="2.5 2" opacity="0.65" />
          </>
        );
      case 'stacked_ovals':
        return (
          <>
            <ellipse cx="18" cy="5.5" rx="11" ry="2.6" strokeWidth="1.2" strokeDasharray="2 1.8" />
            <ellipse cx="18" cy="11.5" rx="11" ry="2.6" strokeWidth="1.2" strokeDasharray="2 1.8" />
            <path d="M 7 17.5 A 11 2.8 0 0 0 29 17.5" strokeWidth={sw} />
            <path d="M 7 17.5 A 11 2.8 0 0 1 29 17.5" strokeWidth="1.1" strokeDasharray="2.5 2" opacity="0.65" />
          </>
        );
      default:
        return <rect x="6" y="4" width="24" height="16" strokeWidth={sw} />;
    }
  };

  // Sketch (roughness=1) and Wild (roughness=2) overlays add authentic hand-drawn wobble + double-stroke pass
  const renderSketchOrWild = () => {
    const isWild = roughness === 2;
    switch (shapeId) {
      case 'line':
        return isWild ? (
          <>
            <path d="M 4 12.5 Q 13 9.5 21 13.5 T 32 11.5" strokeWidth={sw} strokeLinecap="round" />
            <path d="M 5 11.2 Q 18 14.5 31 12.2" strokeWidth="1" opacity="0.6" strokeLinecap="round" />
          </>
        ) : (
          <path d="M 5 12.3 Q 18 10.6 31 12.2" strokeWidth={sw} strokeLinecap="round" />
        );
      case 'arrow':
        return isWild ? (
          <>
            <path d="M 4 12.5 Q 16 9.5 29 12.3" strokeWidth={sw} strokeLinecap="round" />
            <path d="M 5 11.5 Q 18 14 28.5 11.8" strokeWidth="1" opacity="0.55" strokeLinecap="round" />
            <path d="M 23.5 6.5 L 30.5 12 L 24 17.5" strokeWidth={sw} strokeLinecap="round" />
          </>
        ) : (
          <>
            <path d="M 5 12.4 Q 17 10.7 29.5 12" strokeWidth={sw} strokeLinecap="round" />
            <path d="M 24 7.2 Q 27 9.8 30 12 Q 27 14.5 23.8 16.8" strokeWidth={sw} strokeLinecap="round" />
          </>
        );
      case 'double_arrow':
        return (
          <>
            <path d={isWild ? 'M 6.5 12.8 Q 18 9.2 29.5 12.2' : 'M 7 12.3 Q 18 10.8 29 12.2'} strokeWidth={sw} strokeLinecap="round" />
            {isWild && <path d="M 7 11.4 Q 18 14.2 29 11.6" strokeWidth="1" opacity="0.55" />}
            <path d="M 11 7.6 L 5.8 12.1 L 11.2 16.3 M 24.8 7.6 L 30.2 12.1 L 24.6 16.4" strokeWidth={sw} strokeLinecap="round" />
          </>
        );
      case 'curve':
        return isWild ? (
          <>
            <path d="M 4.5 17.5 Q 18 1.5 31.5 16.8" strokeWidth={sw} strokeLinecap="round" />
            <path d="M 5.5 16.2 Q 19 4 30.5 17.8" strokeWidth="1" opacity="0.55" strokeLinecap="round" />
          </>
        ) : (
          <path d="M 5 17 Q 18 2.8 31 16.6" strokeWidth={sw} strokeLinecap="round" />
        );
      case 's_curve':
        return isWild ? (
          <>
            <path d="M 4.5 18.5 C 13 1, 22 23, 31.5 5.5" strokeWidth={sw} strokeLinecap="round" />
            <path d="M 5.5 17.2 C 15 3.5, 21 20.5, 30.5 6.8" strokeWidth="1" opacity="0.55" strokeLinecap="round" />
          </>
        ) : (
          <path d="M 5 17.8 C 14 2.5, 22 21.5, 31 6.2" strokeWidth={sw} strokeLinecap="round" />
        );
      case 'step_line':
        return isWild ? (
          <>
            <path d="M 4.5 18.4 Q 12 17 18.5 18.2 Q 17 12 18.2 5.6 Q 25 7 31.5 5.8" strokeWidth={sw} strokeLinecap="round" />
            <path d="M 5.2 17.5 L 17.5 17.6 L 17.6 6.4 L 30.8 6.5" strokeWidth="1" opacity="0.5" />
          </>
        ) : (
          <path d="M 5 18.2 Q 12 17.5 18 18 L 18.2 6 Q 25 6.6 31 6" strokeWidth={sw} strokeLinecap="round" />
        );
      case 'rectangle':
      case 'rounded_rect': {
        const r = shapeId === 'rounded_rect';
        return isWild ? (
          <>
            <path
              d={
                r
                  ? 'M 9 4.5 Q 18 3.2 27 4.4 Q 31 5 30.4 9.5 Q 31.5 14 30 17.5 Q 29 20.6 25.5 20 Q 17 21 9.5 19.8 Q 5.5 19.5 6 15.5 Q 5 11 6.2 7.5 Q 6.5 4.8 9 4.5 Z'
                  : 'M 5.5 4.6 L 30.8 3.8 L 29.8 20.4 L 5.8 19.7 Z'
              }
              strokeWidth={sw}
              strokeLinejoin="round"
            />
            <path d="M 6.8 5.2 L 29.5 4.9 L 30.5 19.5 L 6.5 20.5 Z" strokeWidth="1" opacity="0.55" />
          </>
        ) : (
          <path
            d={
              r
                ? 'M 9.5 4.2 Q 18 3.7 26.5 4.3 Q 30 4.5 30 8.5 Q 30.3 12.5 29.8 16 Q 29.8 19.8 26.2 19.8 Q 18 20.3 9.8 19.8 Q 6 19.7 6 16 Q 5.8 12 6.2 8.2 Q 6.2 4.3 9.5 4.2 Z'
                : 'M 6 4.4 Q 18 3.7 30 4.3 Q 30.4 12 29.9 19.8 Q 18 20.3 6.2 19.9 Q 5.7 12 6 4.4 Z'
            }
            strokeWidth={sw}
            strokeLinejoin="round"
          />
        );
      }
      case 'ellipse':
        return isWild ? (
          <>
            <path d="M 18 4 C 27 3.2, 32 8.5, 30.5 12.5 C 29 17.5, 24.5 20.8, 17.5 19.8 C 9.5 20.6, 5 16.5, 5.5 11.8 C 6 7, 10.5 3.6, 18 4 Z" strokeWidth={sw} />
            <ellipse cx="18.3" cy="12.2" rx="12" ry="7.6" strokeWidth="1" opacity="0.55" />
          </>
        ) : (
          <path d="M 18 4.2 C 26 3.9, 30.8 7.5, 30.5 12 C 30.2 16.6, 25.5 20, 18 19.9 C 10.2 19.8, 5.5 16.3, 5.6 11.9 C 5.7 7.6, 10.6 4.3, 18 4.2 Z" strokeWidth={sw} />
        );
      default:
        // Use Crisp base + deterministic hand-drawn/wild double-trace effect so all polygons stay crisp & unmistakable
        return (
          <>
            <g transform={isWild ? 'translate(-0.5,-0.3) rotate(-1.5 18 12)' : 'rotate(-0.6 18 12)'}>
              {renderCrisp()}
            </g>
            {isWild ? (
              <g transform="translate(0.7,0.5) rotate(2.1 18 12)" opacity="0.6">
                {renderCrisp()}
              </g>
            ) : (
              <g transform="translate(0.4,0.3)" opacity="0.4">
                {renderCrisp()}
              </g>
            )}
          </>
        );
    }
  };

  return (
    <svg viewBox="0 0 36 24" fill="none" stroke="currentColor" className={className}>
      {roughness === 0 ? renderCrisp() : renderSketchOrWild()}
    </svg>
  );
}
