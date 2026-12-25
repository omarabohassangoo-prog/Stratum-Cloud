import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  refCode: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  public override state: ErrorBoundaryState = {
    hasError: false,
    refCode: '',
  };

  public static getDerivedStateFromError(): ErrorBoundaryState {
    const ref = `ERR-UI-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    return { hasError: true, refCode: ref };
  }

  public override componentDidCatch(): void {
    // Intentionally suppressed raw stack logging in production client UI
  }

  public override render(): React.ReactNode {
    if (this.state.hasError) {
      const isAr = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
      return (
        <div
          dir={isAr ? 'rtl' : 'ltr'}
          className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6 text-slate-900 dark:text-slate-100"
        >
          <div className="max-w-md w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 space-y-4">
            <p className="text-xs font-mono text-red-700 dark:text-red-400">{this.state.refCode}</p>
            <h1 className="text-lg font-semibold">
              {isAr ? 'تعذر عرض هذه الواجهة مؤقتاً' : 'Unable to display this view safely'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {isAr
                ? 'تم عزل الخطأ وحماية حالة التطبيق. يمكنك إعادة تحميل الواجهة للمتابعة.'
                : 'The view error has been safely isolated without exposing internal diagnostics. Reload to continue.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] w-full rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2.5 cursor-pointer transition-colors"
            >
              {isAr ? 'إعادة تحميل المنصة' : 'Reload Platform'}
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
