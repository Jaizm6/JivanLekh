# Shipped Assets Inventory

This file lists every logo and image asset shipped under `public/`.

## App Logo Images (`public/assets/aistudio/`)

| File | Usage | Provenance |
| --- | --- | --- |
| `public/assets/aistudio/JivanLekh-Orange-Cream_27525b69.png` | Default app icon, favicon, PWA manifest icon, desktop/Android icon, theme logo variant (`src/lib/appLogos.ts`, `index.html`, `public/manifest.webmanifest`, `public/sw.js`, `electron/main.cjs`, `electron-builder.yml`) | Provenance: to be confirmed by the repository owner |
| `public/assets/aistudio/JivanLekh-Dark-Mode_75434e22.png` | Dark mode app logo variant (`src/lib/appLogos.ts`) | Provenance: to be confirmed by the repository owner |
| `public/assets/aistudio/JivanLekh-Emerald-Green_50a5cb87.png` | Emerald Green app logo variant (`src/lib/appLogos.ts`) | Provenance: to be confirmed by the repository owner |
| `public/assets/aistudio/JivanLekh-Ocean-Teal_ed25e335.png` | Ocean Teal app logo variant (`src/lib/appLogos.ts`) | Provenance: to be confirmed by the repository owner |
| `public/assets/aistudio/JivanLekh-Royal-Blue_b59ee044.png` | Royal Blue app logo variant (`src/lib/appLogos.ts`) | Provenance: to be confirmed by the repository owner |
| `public/assets/aistudio/JivanLekh-Ruby-Crimson_83801742.png` | Ruby Crimson app logo variant (`src/lib/appLogos.ts`) | Provenance: to be confirmed by the repository owner |

## Other Bundled Visual Assets (via npm dependencies / source)

- **Fonts:** `@fontsource/caveat`, `@fontsource/dm-sans`, `@fontsource/jetbrains-mono`, `@fontsource/plus-jakarta-sans` (`OFL-1.1`), and KaTeX math fonts from `katex` (`MIT`). See `THIRD_PARTY_NOTICES.md`.
- **UI & Provider Icons:** `lucide-react` (`ISC`; portions Feather Icons, `MIT`). Provider rows use neutral `lucide-react` icons with plain provider names (no third-party brand artwork).
- **Notebook Covers & Diagrams:** Procedural CSS gradients and inline SVG patterns authored in source (`src/lib/notebookCovers.tsx`, `src/components/blocks/`).
