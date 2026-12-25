import { Component, type ErrorInfo, type ReactNode } from 'react';
import { usePageContext } from '../../core/page/PageContext.tsx';

interface BoundaryState {
  hasError: boolean;
}

class BodyErrorBoundary extends Component<{ children: ReactNode; isAr: boolean }, BoundaryState> {
  state: BoundaryState = { hasError: false };

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_err: Error, _info: ErrorInfo) {
    // Error details intentionally withheld from client UI
  }

  render() {
    if (this.state.hasError) {
      return (
        <div role="alert" className="max-w-lg mx-auto my-12 rounded-lg border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 p-6 text-center space-y-2">
          <h2 className="text-sm font-semibold text-red-800 dark:text-red-300">
            {this.props.isAr ? 'تعذر عرض محتوى الصفحة' : 'Unable to render page content'}
          </h2>
          <p className="text-xs text-red-700 dark:text-red-400">
            {this.props.isAr ? 'يرجى تحديث الصفحة أو العودة للرئيسية.' : 'Please refresh the page or return home.'}
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

export interface BodyProps {
  loading?: boolean;
  children: ReactNode;
}

/**
 * Structural Component #3: Body
 * Controls main content landmark, responsive container, loading state,
 * and safe error boundary around Spider, Section1, Section2, and Section3.
 */
export function Body({ loading, children }: BodyProps) {
  const { page, locale } = usePageContext();
  const isAr = locale === 'ar';
  const isLoading = loading ?? page.body.loading ?? false;

  return (
    <main
      id="main-content"
      data-page-component="Body"
      data-page-order="3"
      aria-label={page.body.ariaLabel || page.name}
      className={`flex-1 w-full min-w-0 ${page.body.containerClass ?? ''}`}
    >
      <BodyErrorBoundary isAr={isAr}>
        {isLoading ? (
          <div className="py-20 text-center text-sm text-slate-500">
            {isAr ? 'جارٍ تحميل الصفحة...' : 'Loading page...'}
          </div>
        ) : (
          <div className={`w-full mx-auto ${page.body.maxWidthClass ?? ''} ${page.body.paddingClass ?? ''}`}>
            {children}
          </div>
        )}
      </BodyErrorBoundary>
    </main>
  );
}
