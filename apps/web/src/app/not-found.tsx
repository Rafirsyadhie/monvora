import { Wordmark } from '@/components/brand/wordmark';
import { ButtonLink } from '@/components/ui/button';
import { useDocumentTitle } from '@/lib/document-title';

export function NotFoundPage() {
  useDocumentTitle('Page not found');
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-4">
      <Wordmark />
      <h1 className="mt-6 text-2xl font-semibold tracking-tight text-ink">Page not found</h1>
      <p className="mt-2 text-ink-muted">The address may be mistyped, or the page has moved.</p>
      <ButtonLink href="/" variant="secondary" className="mt-6 self-start">
        Go to the home page
      </ButtonLink>
    </main>
  );
}
