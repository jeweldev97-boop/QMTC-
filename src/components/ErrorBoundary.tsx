import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
  detailText: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    errorMessage: '',
    detailText: '',
  };

  static getDerivedStateFromError(error: Error): State {
    const raw = error.message || 'Unexpected error';
    try {
      const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string };
      if (parsed && typeof parsed === 'object' && parsed.error) {
        return {
          hasError: true,
          errorMessage: parsed.error,
          detailText: parsed.path
            ? `${parsed.operationType ?? 'operation'} (${parsed.path})`
            : parsed.operationType ?? '',
        };
      }
    } catch {
      // plain error message
    }
    return {
      hasError: true,
      errorMessage: raw,
      detailText: '',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
          <div className="w-full max-w-md rounded-2xl border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-4 shadow-sm">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h1 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Something went wrong / সিস্টেম এরর হয়েছে
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 break-words">
                  {this.state.errorMessage}
                </p>
                {this.state.detailText && (
                  <p className="text-[11px] font-mono-num text-slate-400 dark:text-slate-500 mt-1">
                    {this.state.detailText}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reload Application / রিলোড করুন</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
