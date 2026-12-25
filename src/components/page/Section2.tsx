import type { ReactNode } from 'react';
import { usePageContext } from '../../core/page/PageContext.tsx';

export interface Section2Props {
  children?: ReactNode;
}

/**
 * Structural Component #6: Section2
 * Second independently configurable content section (primary content, tables,
 * forms, features, service details). Keeps DOM slot valid when empty/hidden.
 */
export function Section2({ children }: Section2Props) {
  const { page, locale } = usePageContext();
  const cfg = page.section2;
  const hidden = Boolean(cfg.hidden || (!children && !cfg.emptyStateMessage));

  return (
    <section
      id={cfg.id}
      data-page-component="Section2"
      data-page-order="6"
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
