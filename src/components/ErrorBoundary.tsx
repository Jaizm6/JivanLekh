import React from 'react';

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
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Try Again
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors"
              >
                Reload Jivanlekh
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
  onResetBlock?: () => void;
  children: React.ReactNode;
}

interface BlockBoundaryState {
  hasError: boolean;
}

export class BlockErrorBoundary extends React.Component<
  BlockBoundaryProps,
  BlockBoundaryState
> {
  constructor(props: BlockBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): BlockBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="my-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
          <span className="text-amber-800 dark:text-amber-200 font-medium">
            Could not render {this.props.label || 'this block'}.
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false })}
              className="px-2 py-1 rounded-md border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-200 font-semibold"
            >
              Retry
            </button>
            {this.props.onResetBlock && (
              <button
                type="button"
                onClick={() => {
                  this.props.onResetBlock?.();
                  this.setState({ hasError: false });
                }}
                className="px-2 py-1 rounded-md bg-amber-600 text-white font-semibold"
              >
                Reset Block
              </button>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
