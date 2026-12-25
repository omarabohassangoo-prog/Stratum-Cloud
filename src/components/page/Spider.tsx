import { useEffect, type ReactNode } from 'react';
import { usePageContext } from '../../core/page/PageContext.tsx';
import { sendAnalyticsEvent } from '../../frontend/shared/analyticsClient.ts';

export interface SpiderProps {
  onInit?: () => void;
  onEvent?: (eventName: string, detail?: Record<string, unknown>) => void;
  children?: ReactNode;
}

/**
 * Structural Component #4: Spider
 * Coordinates page-level initialization, lifecycle hooks, event dispatching,
 * and consent-aware analytics tracking without duplicating backend logic.
 */
export function Spider({ onInit, onEvent, children }: SpiderProps) {
  const { page, locale, consentAnalytics } = usePageContext();

  useEffect(() => {
    onInit?.();
    onEvent?.('page.init', { pageId: page.id, path: page.path, locale });

    if (page.analyticsEnabled && page.spider.trackAnalytics && consentAnalytics) {
      sendAnalyticsEvent({
        type: page.spider.analyticsEvent ?? 'page_view',
        path: page.path,
        language: locale,
        consentAnalytics: true,
        label: page.id,
      });
    }

    if (page.spider.autoRefreshMs && page.spider.autoRefreshMs >= 5000) {
      const timer = window.setInterval(() => {
        onEvent?.('page.refresh', { pageId: page.id });
      }, page.spider.autoRefreshMs);
      return () => window.clearInterval(timer);
    }
    return undefined;
  }, [page.id, page.path, page.analyticsEnabled, page.spider.trackAnalytics, page.spider.analyticsEvent, page.spider.autoRefreshMs, locale, consentAnalytics, onInit, onEvent]);

  return (
    <div
      data-page-component="Spider"
      data-page-order="4"
      data-spider-page-id={page.spider.pageId}
      data-spider-lifecycle={page.spider.lifecycleTag || page.lifecycle}
      hidden={!children}
    >
      {children}
    </div>
  );
}
