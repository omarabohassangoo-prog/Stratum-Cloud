import { websiteApi } from './websiteApi.ts';
import type { AnalyticsEventType, Lang } from '../../modules/website/types.ts';

/**
 * Privacy-aware first-party event collector respecting user consent and Do Not Track.
 */
export function sendAnalyticsEvent(params: {
  type: AnalyticsEventType;
  path: string;
  language: Lang;
  consentAnalytics: boolean;
  label?: string;
}) {
  if (!params.consentAnalytics) return;
  if (typeof navigator !== 'undefined' && (navigator.doNotTrack === '1' || (window as unknown as { doNotTrack?: string }).doNotTrack === '1')) {
    return;
  }
  const campaign = new URLSearchParams(window.location.search).get('utm_campaign') || undefined;
  void websiteApi
    .trackEvent({
      type: params.type,
      path: params.path,
      referrer: document.referrer || 'direct',
      language: params.language,
      consentAnalytics: params.consentAnalytics,
      campaign,
      label: params.label,
    })
    .catch(() => {
      // Never disrupt UX for analytics failures
    });
}
