import { ShieldAlert } from 'lucide-react';
import { PageLayout, type PageLayoutProps } from './PageLayout.tsx';
import type { PageRegistry } from './PageRegistry.ts';
import type { PageRole } from './PageSchema.ts';

interface PageRendererProps extends Omit<PageLayoutProps, 'page'> {
  registry: PageRegistry;
  pageId: string;
  currentRole?: PageRole;
}

/**
 * Resolves a page definition from the central PageRegistry, validates permissions,
 * and renders it exclusively through the mandatory 8-component PageLayout.
 */
export function PageRenderer({
  registry,
  pageId,
  currentRole = 'public',
  ...layoutProps
}: PageRendererProps) {
  const def = registry.get(pageId);
  if (!def) {
    return null;
  }

  if (!registry.canAccess(pageId, currentRole)) {
    const isAr = layoutProps.locale === 'ar';
    return (
      <PageLayout
        {...layoutProps}
        page={def}
        section1Slot={
          <div className="max-w-lg mx-auto py-16 text-center space-y-3">
            <ShieldAlert className="w-8 h-8 text-amber-600 mx-auto" aria-hidden="true" />
            <h1 className="text-xl font-semibold">
              {isAr ? 'غير مصرح بالوصول' : 'Access Restricted'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {isAr
                ? 'دورك الحالي لا يملك صلاحية عرض هذه الصفحة.'
                : 'Your current role does not have permission to view this page.'}
            </p>
          </div>
        }
      />
    );
  }

  return <PageLayout {...layoutProps} page={def} />;
}
