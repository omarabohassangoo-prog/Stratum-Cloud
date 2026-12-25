import { useEffect, useState } from 'react';
import { websiteApi } from '../../shared/websiteApi.ts';
import type { Lang } from '../../../modules/website/types.ts';

interface AdSlotProps {
  pageType: string;
  path: string;
  placementId?: string;
  locale: Lang;
  consentAdvertising: boolean;
}

/**
 * Policy-compliant Google AdSense placement wrapper.
 * Queries the server-side Ad Placement Engine so forbidden pages, unverified
 * accounts, and non-consenting visitors never receive advertisements.
 */
export function AdSlot({ pageType, path, placementId, locale, consentAdvertising }: AdSlotProps) {
  const [unit, setUnit] = useState<{ name: string; slotId: string; format: string } | null>(null);

  useEffect(() => {
    const device = window.innerWidth < 640 ? 'mobile' : window.innerWidth < 1024 ? 'tablet' : 'desktop';
    let cancelled = false;
    websiteApi
      .evaluateAds({ pageType, path, lang: locale, device, consentAdvertising, placementId })
      .then((res) => {
        if (!cancelled && res.allowed && res.placements[0]?.unit) {
          setUnit(res.placements[0].unit);
        } else if (!cancelled) {
          setUnit(null);
        }
      })
      .catch(() => {
        if (!cancelled) setUnit(null);
      });
    return () => {
      cancelled = true;
    };
  }, [pageType, path, placementId, locale, consentAdvertising]);

  // Render nothing when blocked, unverified, disabled, or missing consent
  if (!unit || !unit.slotId) return null;

  return (
    <aside
      aria-label={locale === 'ar' ? 'مساحة إعلانية' : 'Advertisement'}
      className="my-6 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40 p-4 text-center"
    >
      <div className="text-[11px] uppercase tracking-wider text-slate-400 mb-1">
        {locale === 'ar' ? 'إعلان' : 'Advertisement'}
      </div>
      <div className="text-xs text-slate-500 font-mono" dir="ltr">
        AdSense Slot: {unit.slotId} ({unit.format})
      </div>
    </aside>
  );
}
