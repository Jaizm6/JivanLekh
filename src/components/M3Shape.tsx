import React from 'react';

/**
 * Google Material 3 Expressive geometric shape primitives.
 * Ready to apply wherever requested across buttons, badges, avatars, and containers.
 */
export type M3ShapeName =
  | 'circle'
  | 'square'
  | 'squircle'
  | 'pill'
  | 'flower'
  | 'clover'
  | 'cookie'
  | 'soft-burst'
  | 'arch'
  | 'pentagon'
  | 'gem';

export const M3_SHAPE_CATALOG: { id: M3ShapeName; label: string; description: string }[] = [
  { id: 'flower', label: 'Flower (8-petal Scallop)', description: 'Soft 8-lobe Material 3 expressive flower' },
  { id: 'clover', label: 'Clover (4-leaf)', description: 'Rounded 4-petal organic clover' },
  { id: 'cookie', label: 'Cookie (12-scallop)', description: 'Gentle 12-lobe wavy circle' },
  { id: 'soft-burst', label: 'Soft Burst', description: 'Rounded starburst accent badge' },
  { id: 'pentagon', label: 'Soft Pentagon', description: 'Rounded 5-sided Material 3 expressive badge' },
  { id: 'gem', label: 'Soft Gem', description: 'Cushioned diamond container' },
  { id: 'circle', label: 'Circle', description: 'Pure circular container' },
  { id: 'squircle', label: 'Squircle (Rounded Square)', description: 'Super-ellipse Material 3 tile' },
  { id: 'square', label: 'Soft Square', description: 'Crisp medium-rounded square' },
  { id: 'pill', label: 'Pill (Stadium)', description: 'Full-radius stadium capsule' },
  { id: 'arch', label: 'Arch', description: 'Domed top with soft rounded base' },
];

const M3_SVG_PATHS: Partial<Record<M3ShapeName, string>> = {
  // 8-petal Material 3 Expressive Flower (100x100 viewBox)
  flower:
    'M50 4 C56.5 4 61 9.8 66.8 11.4 C72.6 13 79.4 10.6 84 15.2 C88.6 19.8 86.2 26.6 87.8 32.4 C89.4 38.2 95.2 42.7 95.2 49.2 C95.2 55.7 89.4 60.2 87.8 66 C86.2 71.8 88.6 78.6 84 83.2 C79.4 87.8 72.6 85.4 66.8 87 C61 88.6 56.5 94.4 50 94.4 C43.5 94.4 39 88.6 33.2 87 C27.4 85.4 20.6 87.8 16 83.2 C11.4 78.6 13.8 71.8 12.2 66 C10.6 60.2 4.8 55.7 4.8 49.2 C4.8 42.7 10.6 38.2 12.2 32.4 C13.8 26.6 11.4 19.8 16 15.2 C20.6 10.6 27.4 13 33.2 11.4 C39 9.8 43.5 4 50 4 Z',
  // 4-leaf Clover (100x100 viewBox)
  clover:
    'M50 8 C62 8 71 4 81 14 C91 24 87 33 87 45 C87 57 95 66 85 78 C75 90 62 86 50 86 C38 86 25 90 15 78 C5 66 13 57 13 45 C13 33 9 24 19 14 C29 4 38 8 50 8 Z',
  // 12-scallop Cookie (100x100 viewBox)
  cookie:
    'M50 4 C54 4 57 8 61 9 C65 10 70 7 73 10 C77 12 77 17 80 20 C83 23 88 23 90 27 C93 30 90 35 91 39 C92 43 96 46 96 50 C96 54 92 57 91 61 C90 65 93 70 90 73 C88 77 83 77 80 80 C77 83 77 88 73 90 C70 93 65 90 61 91 C57 92 54 96 50 96 C46 96 43 92 39 91 C35 90 30 93 27 90 C23 88 23 83 20 80 C17 77 12 77 10 73 C7 70 10 65 9 61 C8 57 4 54 4 50 C4 46 8 43 9 39 C10 35 7 30 10 27 C12 23 17 23 20 20 C23 17 23 12 27 10 C30 7 35 10 39 9 C43 8 46 4 50 4 Z',
  // Soft Burst (100x100 viewBox)
  'soft-burst':
    'M50 3 L61 15 L77 11 L81 27 L95 36 L89 50 L95 64 L81 73 L77 89 L61 85 L50 97 L39 85 L23 89 L19 73 L5 64 L11 50 L5 36 L19 27 L23 11 L39 15 Z',
  // Arch (100x100 viewBox)
  arch: 'M10 50 C10 22 26 6 50 6 C74 6 90 22 90 50 L90 80 C90 89 83 94 74 94 L26 94 C17 94 10 89 10 80 Z',
  // Soft Rounded Pentagon (100x100 viewBox)
  pentagon:
    'M50 6 C57 6 88 28 92 38 C96 48 84 85 75 91 C66 96 34 96 25 91 C16 85 4 48 8 38 C12 28 43 6 50 6 Z',
  // Soft Cushioned Gem (100x100 viewBox)
  gem:
    'M50 5 C60 5 95 40 95 50 C95 60 60 95 50 95 C40 95 5 60 5 50 C5 40 40 5 50 5 Z',
};

interface M3ShapeProps {
  shape: M3ShapeName;
  className?: string;
  fillClassName?: string;
  strokeClassName?: string;
  strokeWidth?: number;
  fillStyle?: React.CSSProperties;
  children?: React.ReactNode;
}

export function M3Shape({
  shape,
  className = 'w-10 h-10',
  fillClassName = 'text-emerald-600',
  strokeClassName,
  strokeWidth = 0.85,
  fillStyle,
  children,
}: M3ShapeProps) {
  const svgPath = M3_SVG_PATHS[shape];

  if (!svgPath) {
    const radiusClass =
      shape === 'circle' || shape === 'pill'
        ? 'rounded-full'
        : shape === 'squircle'
          ? 'rounded-[30%]'
          : 'rounded-xl';
    return (
      <div
        className={`relative inline-flex items-center justify-center ${radiusClass} ${className}`}
        style={fillStyle}
      >
        {children}
      </div>
    );
  }

  return (
    <div
      className={`relative inline-flex items-center justify-center ${className}`}
    >
      <svg
        viewBox="0 0 100 100"
        aria-hidden="true"
        className={`absolute inset-0 w-full h-full overflow-visible ${fillClassName}`}
        style={fillStyle}
      >
        <path
          d={svgPath}
          fill="currentColor"
          className={strokeClassName}
          strokeWidth={strokeClassName ? strokeWidth : undefined}
          vectorEffect={strokeClassName ? 'non-scaling-stroke' : undefined}
        />
      </svg>
      <div className="relative z-10 flex items-center justify-center">
        {children}
      </div>
    </div>
  );
}
