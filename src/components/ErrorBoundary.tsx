import React from 'react';
import { appLog, logAppReload } from '../lib/appLog';
import { recordStartupCrash, triggerSelfHeal } from '../lib/selfHeal';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Unexpected application error',
    };
  }

  componentDidCatch(error: Error): void {
    appLog.error(
      'errorBoundary',
      'APP_RENDER_CRASH',
      error?.message || 'Unexpected application error'
    );
    recordStartupCrash();
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
          <div className="max-w-md w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Something went wrong
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 break-words">
              {this.state.message}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Try Again
              </button>
              <button
                type="button"
                onClick={() => {
                  logAppReload('error_boundary_user_reload');
                  window.location.reload();
                }}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors"
              >
                Reload JivanLekh
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

interface BlockBoundaryProps {
  label?: string;
  rawText?: string;
  onResetBlock?: () => void;
  children: React.ReactNode;
}

interface BlockBoundaryState {
  hasError: boolean;
  copied: boolean;
}

export class BlockErrorBoundary extends React.Component<
  BlockBoundaryProps,
  BlockBoundaryState
> {
  constructor(props: BlockBoundaryProps) {
    super(props);
    this.state = { hasError: false, copied: false };
  }

  static getDerivedStateFromError(): Pick<BlockBoundaryState, 'hasError'> {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    appLog.error(
      'block',
      'BLOCK_RENDER_CRASH',
      error?.message || `Failed to render ${this.props.label || 'block'}`
    );
    void triggerSelfHeal('block_render_crash');
  }

  private handleCopyRaw = async () => {
    const raw = this.props.rawText ?? '';
    if (!raw) return;
    try {
      await navigator.clipboard.writeText(raw);
      this.setState({ copied: true });
      setTimeout(() => this.setState({ copied: false }), 1500);
    } catch (err) {
      appLog.warn(
        'block',
        'RAW_COPY_FAIL',
        err instanceof Error ? err.message : 'Unable to copy raw block text'
      );
    }
  };

  render() {
    if (this.state.hasError) {
      const hasRaw = typeof this.props.rawText === 'string' && this.props.rawText.length > 0;
      return (
        <div
          className="my-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-3 space-y-2.5 text-xs"
          data-block-error-fallback="true"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-amber-900 dark:text-amber-200 font-medium">
              Could not render {this.props.label || 'this block'}. Your raw content is preserved below.
            </span>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {hasRaw && (
                <button
                  type="button"
                  onClick={() => void this.handleCopyRaw()}
                  className="min-h-[44px] px-3 py-1.5 rounded-md border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 font-semibold"
                >
                  {this.state.copied ? 'Copied' : 'Copy raw'}
                </button>
              )}
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, copied: false })}
                className="min-h-[44px] px-3 py-1.5 rounded-md border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 font-semibold"
              >
                Retry
              </button>
              {this.props.onResetBlock && (
                <button
                  type="button"
                  onClick={() => {
                    this.props.onResetBlock?.();
                    this.setState({ hasError: false, copied: false });
                  }}
                  className="min-h-[44px] px-3 py-1.5 rounded-md bg-amber-600 text-white font-semibold"
                >
                  Reset Block
                </button>
              )}
            </div>
          </div>
          {hasRaw && (
            <pre className="max-h-48 overflow-auto rounded-lg border border-amber-200 dark:border-amber-900/70 bg-white dark:bg-slate-950 p-2.5 font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words select-text">
              {this.props.rawText}
            </pre>
          )}
        </div>
      );
    }
    return this.props.children;
  }
}
