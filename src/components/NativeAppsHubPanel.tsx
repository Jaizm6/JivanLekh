import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  HardDriveDownload,
  Laptop,
  Monitor,
  Smartphone,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

const GITHUB_REPO_STORAGE_KEY = 'jivanlekh_github_repo_slug_v1';
const DEFAULT_GITHUB_REPO = 'jaiprakashog/JivanLekh-Next';

export function NativeAppsHubPanel() {
  const { isInstallable, isInstalled, isIOS, runtimeShell, install } = usePWAInstall();
  const [repoSlug, setRepoSlug] = useState<string>(() => {
    if (typeof window === 'undefined') return DEFAULT_GITHUB_REPO;
    return window.localStorage.getItem(GITHUB_REPO_STORAGE_KEY) || DEFAULT_GITHUB_REPO;
  });
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [installFeedback, setInstallFeedback] = useState<string | null>(null);

  const cleanRepo = repoSlug.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '') || DEFAULT_GITHUB_REPO;
  const releasesUrl = `https://github.com/${cleanRepo}/releases/tag/latest-build`;
  const allReleasesUrl = `https://github.com/${cleanRepo}/releases`;
  const actionsUrl = `https://github.com/${cleanRepo}/actions/workflows/build-native-apps.yml`;

  const handleSaveRepo = (val: string) => {
    setRepoSlug(val);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(GITHUB_REPO_STORAGE_KEY, val.trim() || DEFAULT_GITHUB_REPO);
    }
  };

  const copyText = (text: string, id: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedCmd(id);
    window.setTimeout(() => {
      setCopiedCmd((cur) => (cur === id ? null : cur));
    }, 1800);
  };

  const handleDirectInstallClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) {
        setInstallFeedback('JivanLekh installed on your device!');
      }
      return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
      return;
    }
    setInstallFeedback(
      'To install directly from browser: open browser menu (⋮) → "Install JivanLekh" or download your native OS installer below.'
    );
  };

  const runtimeLabel =
    runtimeShell === 'jivanos_desktop'
      ? 'JivanOS Native Desktop Shell (Electron)'
      : runtimeShell === 'capacitor_android'
        ? 'JivanOS Native Android App (Capacitor)'
        : runtimeShell === 'pwa_standalone'
          ? 'Installed Standalone App (PWA)'
          : 'Web Browser Session';

  return (
    <div className="space-y-4">
      {/* 1. Current Runtime & Instant In-App PWA Install Banner */}
      <div className="rounded-[22px] bg-white dark:bg-slate-900 jl-surface border border-slate-200/85 dark:border-slate-800 jl-border p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              <Sparkles className="w-3.5 h-3.5" />
              <span>JivanOS Cross-Platform Native Engine</span>
            </div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Active Runtime: {runtimeLabel}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Install immediately as a standalone offline app or download auto-compiled native binaries from your GitHub repository.
            </p>
          </div>

          {!isInstalled ? (
            <button
              type="button"
              onClick={() => void handleDirectInstallClick()}
              className="h-9 px-4 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition cursor-pointer shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isIOS ? 'Install on iPhone / iPad' : 'Install App Now'}</span>
            </button>
          ) : (
            <span className="h-8 px-3 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5" />
              <span>Installed Native / Standalone</span>
            </span>
          )}
        </div>

        {installFeedback && (
          <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-800 dark:text-amber-200">
            {installFeedback}
          </div>
        )}

        {showIOSGuide && (
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs space-y-1.5">
            <div className="font-bold text-slate-900 dark:text-white">
              Install on iOS / iPadOS Safari:
            </div>
            <p className="text-slate-600 dark:text-slate-300">
              1. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.<br />
              2. Scroll down and tap <strong>Add to Home Screen</strong>.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-1 h-7 px-3 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold"
            >
              Got it
            </button>
          </div>
        )}
      </div>

      {/* 2. GitHub Repository Auto-Compile Configuration */}
      <div className="rounded-[22px] bg-white dark:bg-slate-900 jl-surface border border-slate-200/85 dark:border-slate-800 jl-border p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-[13.5px] font-bold text-slate-900 dark:text-white">
              GitHub Actions Auto-Compiler (Just Like JivanOS)
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Every <code className="font-mono text-emerald-600 dark:text-emerald-400">git push</code> to your GitHub repo automatically triggers <code className="font-mono">.github/workflows/build-native-apps.yml</code> and publishes all native installers to GitHub Releases.
            </p>
          </div>
          <a
            href={actionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-8 px-3 rounded-full border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 shrink-0"
          >
            <span>GitHub Actions</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
          <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 shrink-0">
            GitHub Repo (<code className="font-mono">owner/repo</code>):
          </label>
          <input
            type="text"
            value={repoSlug}
            onChange={(e) => handleSaveRepo(e.target.value)}
            placeholder="jaiprakashog/JivanLekh-Next"
            className="flex-1 h-8 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
          />
          <a
            href={allReleasesUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-8 px-3.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
          >
            <HardDriveDownload className="w-3.5 h-3.5" />
            <span>Open Releases</span>
          </a>
        </div>
      </div>

      {/* 3. Platform Native App Cards: Android, Windows, Linux, macOS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Android Native (.APK & .AAB) */}
        <div className="rounded-[22px] bg-white dark:bg-slate-900 jl-surface border border-slate-200/85 dark:border-slate-800 jl-border p-4 shadow-2xs flex flex-col justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="w-9 h-9 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <Smartphone className="w-5 h-5" />
              </span>
              <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800">
                Capacitor Android
              </span>
            </div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              Android Native (.APK & .AAB)
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Signed Universal <code className="font-mono">JivanLekh-Android-Universal.apk</code> & Play Store <code className="font-mono">.aab</code> with native Google Drive OAuth & notification pinning.
            </p>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <a
              href={releasesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 h-8 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download .APK</span>
            </a>
          </div>
        </div>

        {/* Windows Native (.EXE NSIS + Portable) */}
        <div className="rounded-[22px] bg-white dark:bg-slate-900 jl-surface border border-slate-200/85 dark:border-slate-800 jl-border p-4 shadow-2xs flex flex-col justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="w-9 h-9 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                <Monitor className="w-5 h-5" />
              </span>
              <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200/60 dark:border-sky-800">
                Windows 10 / 11 (x64)
              </span>
            </div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              Windows Native (.EXE Setup & Portable)
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              NSIS Desktop Installer (<code className="font-mono">JivanLekh-Windows-nsis.exe</code>) and zero-install Portable executable with system tray & JivanOS bridge.
            </p>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <a
              href={releasesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 h-8 px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download .EXE</span>
            </a>
          </div>
        </div>

        {/* Linux Native (.AppImage, .DEB, .RPM) */}
        <div className="rounded-[22px] bg-white dark:bg-slate-900 jl-surface border border-slate-200/85 dark:border-slate-800 jl-border p-4 shadow-2xs flex flex-col justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="w-9 h-9 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <Terminal className="w-5 h-5" />
              </span>
              <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/60 dark:border-amber-800">
                Ubuntu / Debian / Arch / Fedora
              </span>
            </div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              Linux Native (.AppImage & .DEB)
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Universal <code className="font-mono">.AppImage</code>, Debian/Ubuntu <code className="font-mono">.deb</code>, and Fedora/RHEL <code className="font-mono">.rpm</code> packages compiled automatically on Ubuntu runners.
            </p>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <a
              href={releasesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 h-8 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download .AppImage / .DEB</span>
            </a>
          </div>
        </div>

        {/* macOS Native (.DMG & .ZIP) */}
        <div className="rounded-[22px] bg-white dark:bg-slate-900 jl-surface border border-slate-200/85 dark:border-slate-800 jl-border p-4 shadow-2xs flex flex-col justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="w-9 h-9 rounded-2xl bg-purple-500/15 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                <Laptop className="w-5 h-5" />
              </span>
              <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200/60 dark:border-purple-800">
                Apple Silicon & Intel
              </span>
            </div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              macOS Native (.DMG & .ZIP)
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Native macOS disk image (<code className="font-mono">.dmg</code>) for M1/M2/M3/M4 Apple Silicon (<code className="font-mono">arm64</code>) and Intel (<code className="font-mono">x64</code>) Macs.
            </p>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <a
              href={releasesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 h-8 px-3 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download .DMG</span>
            </a>
          </div>
        </div>
      </div>

      {/* 4. JivanOS GitHub Push-to-Compile Quick Reference */}
      <div className="rounded-[22px] bg-white dark:bg-slate-900 jl-surface border border-slate-200/85 dark:border-slate-800 jl-border p-4 shadow-2xs space-y-2.5">
        <div className="text-xs font-bold text-slate-900 dark:text-white">
          How Automatic GitHub Compilation Works
        </div>
        <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
          <p>
            1. Push any code change to your GitHub repository (<code className="font-mono">main</code> or <code className="font-mono">master</code> branch), or push a release tag (<code className="font-mono">git tag v1.0.0 && git push --tags</code>).
          </p>
          <p>
            2. GitHub Actions automatically runs <code className="font-mono">.github/workflows/build-native-apps.yml</code> in the cloud across Ubuntu, Windows, macOS, and Android SDK runners.
          </p>
          <p>
            3. All compiled installers (<code className="font-mono">.apk</code>, <code className="font-mono">.aab</code>, <code className="font-mono">.exe</code>, <code className="font-mono">.AppImage</code>, <code className="font-mono">.deb</code>, <code className="font-mono">.dmg</code>) are automatically attached to your repository&apos;s <strong>GitHub Releases</strong> page.
          </p>
        </div>

        <div className="pt-1 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              copyText('git add . && git commit -m "Update JivanLekh" && git push origin main', 'push')
            }
            className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-mono inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200"
          >
            {copiedCmd === 'push' ? (
              <Check className="w-3 h-3 text-emerald-600" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
            <span>git push origin main</span>
          </button>
          <button
            type="button"
            onClick={() =>
              copyText('git tag v3.5.0 && git push origin v3.5.0', 'tag')
            }
            className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-mono inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200"
          >
            {copiedCmd === 'tag' ? (
              <Check className="w-3 h-3 text-emerald-600" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
            <span>git tag v3.5.0 && git push origin v3.5.0</span>
          </button>
        </div>
      </div>
    </div>
  );
}
