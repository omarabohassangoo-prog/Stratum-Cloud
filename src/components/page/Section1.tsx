import type { ReactNode } from 'react';
import { usePageContext } from '../../core/page/PageContext.tsx';

export interface Section1Props {
  children?: ReactNode;
}

/**
 * Structural Component #5: Section1
 * First independently configurable content section (hero, intro, summary,
 * auth/error/maintenance header band). Keeps DOM slot valid when empty/hidden.
 */
export function Section1({ children }: Section1Props) {
  const { page, locale } = usePageContext();
  const cfg = page.section1;
  const hidden = Boolean(cfg.hidden || (!children && !cfg.emptyStateMessage));

  return (
    <section
      id={cfg.id}
      data-page-component="Section1"
      data-page-order="5"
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
