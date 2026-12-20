import React, { createContext, useContext } from 'react';
import type { AppLogoId } from '../types/jivanlekh';
import {
  DEFAULT_APP_LOGO_ID,
  getAppLogoOption,
  type AppLogoOption,
} from '../lib/appLogos';
import {
  isImageCachedSync,
  markImageCached,
  preloadImageEagerSync,
} from '../utils/motion';

const AppLogoContext = createContext<AppLogoId>(DEFAULT_APP_LOGO_ID);

export function AppLogoProvider({
  logoId,
  children,
}: {
  logoId?: AppLogoId;
  children: React.ReactNode;
}) {
  return (
    <AppLogoContext.Provider value={logoId ?? DEFAULT_APP_LOGO_ID}>
      {children}
    </AppLogoContext.Provider>
  );
}

export function useAppLogo(): AppLogoOption {
  const logoId = useContext(AppLogoContext);
  return getAppLogoOption(logoId);
}

interface JivanlekhLogoProps {
  className?: string;
  variant?: 'tile' | 'mark';
  logoId?: AppLogoId;
}

/**
 * Official JivanLekh App Logo — Orange Cream by default, with user-selectable
 * variants configured in Settings -> Display & Appearance.
 */
export function JivanlekhLogo({
  className = 'w-9 h-9',
  variant = 'tile',
  logoId,
}: JivanlekhLogoProps) {
  const contextLogoId = useContext(AppLogoContext);
  const option = getAppLogoOption(logoId ?? contextLogoId);

  const shapeClass =
    variant === 'mark'
      ? 'rounded-[24%] shadow-2xs'
      : 'rounded-[24%] shadow-xs ring-1 ring-black/5 dark:ring-white/10';

  const isCached = isImageCachedSync(option.src) || preloadImageEagerSync(option.src);

  return (
    <div
      className={`inline-flex items-center justify-center shrink-0 overflow-hidden select-none ${shapeClass} ${className}`}
    >
      <img
        src={option.src}
        alt={`JivanLekh ${option.name} logo`}
        draggable={false}
        loading="eager"
        decoding={isCached ? 'sync' : 'async'}
        onLoad={() => markImageCached(option.src)}
        className="w-full h-full object-cover scale-[1.03]"
      />
    </div>
  );
}
