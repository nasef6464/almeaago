import { Component, type ErrorInfo, type ReactNode } from 'react';

export interface RouteErrorBoundaryProps {
  children: ReactNode;
  title?: string;
  description?: string;
  homeHref?: string;
  compact?: boolean;
  resetKeys?: readonly unknown[];
  onReset?: () => void;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
}

interface RouteErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export function areResetKeysEqual(
  prev?: readonly unknown[],
  next?: readonly unknown[],
): boolean {
  if (prev === next) return true;
  if (!prev || !next || prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i += 1) {
    if (!Object.is(prev[i], next[i])) return false;
  }
  return true;
}

const DEFAULT_TITLE = 'تعذر عرض هذا الجزء حاليًا';
const DEFAULT_DESCRIPTION =
  'حدث خلل مؤقت أثناء تحميل هذه الأداة أو الصفحة. يمكنك إعادة المحاولة دون فقدان بقية الصفحة أو العودة للرئيسية.';

export class RouteErrorBoundary extends Component<
  RouteErrorBoundaryProps,
  RouteErrorBoundaryState
> {
  constructor(props: RouteErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): RouteErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    if (this.props.onError) {
      this.props.onError(error, errorInfo);
      return;
    }
    console.error('RouteErrorBoundary caught error:', error, errorInfo);
  }

  componentDidUpdate(prevProps: RouteErrorBoundaryProps) {
    if (
      this.state.hasError &&
      !areResetKeysEqual(prevProps.resetKeys, this.props.resetKeys)
    ) {
      this.setState({ hasError: false, error: null });
    }
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  handleGoHome = () => {
    this.setState({ hasError: false, error: null });
    const target = this.props.homeHref || '/';
    if (typeof window !== 'undefined') {
      window.location.href = target;
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const title = this.props.title || DEFAULT_TITLE;
    const description = this.props.description || DEFAULT_DESCRIPTION;
    const containerClass = this.props.compact
      ? 'w-full rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-center'
      : 'flex min-h-[240px] w-full items-center justify-center rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm';

    return (
      <div dir="rtl" role="alert" className={containerClass}>
        <div className="mx-auto max-w-lg space-y-3">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
            <svg
              className="h-6 w-6"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              />
            </svg>
          </div>
          <h3 className="text-base font-black text-slate-900">{title}</h3>
          <p className="text-xs font-bold leading-6 text-slate-600">{description}</p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="inline-flex min-h-10 items-center justify-center rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white transition hover:bg-indigo-700"
            >
              إعادة المحاولة
            </button>
            <button
              type="button"
              onClick={this.handleGoHome}
              className="inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-black text-slate-700 transition hover:bg-slate-50"
            >
              العودة للرئيسية
            </button>
          </div>
        </div>
      </div>
    );
  }
}
