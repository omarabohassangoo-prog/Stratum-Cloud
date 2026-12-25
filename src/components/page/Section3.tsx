import type { ReactNode } from 'react';
import { usePageContext } from '../../core/page/PageContext.tsx';

export interface Section3Props {
  children?: ReactNode;
}

/**
 * Structural Component #7: Section3
 * Third independently configurable content section (related content, recommendations,
 * support links, secondary widgets). Keeps DOM slot valid when empty/hidden.
 */
export function Section3({ children }: Section3Props) {
  const { page, locale } = usePageContext();
  const cfg = page.section3;
  const hidden = Boolean(cfg.hidden || (!children && !cfg.emptyStateMessage));

  return (
    <section
      id={cfg.id}
      data-page-component="Section3"
      data-page-order="7"
      aria-label={cfg.ariaLabel || cfg.title?.[locale]}
      hidden={hidden}
      className={cfg.className ?? ''}
    >
      {children ?? (cfg.emptyStateMessage ? (
        <div className="py-6 text-center text-xs text-slate-500">
          {cfg.emptyStateMessage[locale]}
        </div>
      ) : null)}
    </section>
  );
}
