import { useEffect } from 'react';

const SITE = 'Monvora';

/**
 * Names the browser tab after the page ("Budgets · Monvora"), so tabs,
 * history and screen readers can tell pages apart (WCAG 2.4.2). Leaving the
 * page puts the plain site name back, so a page without a title never shows
 * the previous one's.
 */
export function useDocumentTitle(title: string | null | undefined) {
  useEffect(() => {
    if (!title) return;
    document.title = title.includes(SITE) ? title : `${title} · ${SITE}`;
    return () => {
      document.title = SITE;
    };
  }, [title]);
}
