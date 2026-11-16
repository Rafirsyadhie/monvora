import { useEffect } from 'react';
import { LogOut } from 'lucide-react';
import { Wordmark } from '@/components/brand/wordmark';
import { Button } from '@/components/ui/button';
import { InlineAlert } from '@/components/ui/feedback';
import { Spinner } from '@/components/ui/spinner';
import { useEndDemo, useResumeDemo } from './api';

/**
 * Shown at the top of every app page in the demo: what it is, how long it
 * lasts, and the two ways out. Both delete the demo.
 */
export function DemoBanner() {
  const end = useEndDemo();
  return (
    <aside
      aria-label="Demo"
      className="flex flex-col gap-2 border-b border-line bg-brand-soft px-4 py-2.5 text-[13px] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-10 print:hidden"
    >
      <p className="text-pretty text-ink">
        <span className="font-semibold">You’re in the demo.</span>{' '}
        <span className="text-ink-muted">
          Everything here is example data. It’s deleted after 24 hours, and nothing carries over to
          a real account.
        </span>
      </p>
      <div className="flex shrink-0 gap-2">
        <Button
          variant="primary"
          size="sm"
          isPending={end.isPending && end.variables === '/sign-up'}
          isDisabled={end.isPending}
          onPress={() => end.mutate('/sign-up')}
        >
          Create your account
        </Button>
        <Button
          variant="secondary"
          size="sm"
          isPending={end.isPending && end.variables === '/'}
          isDisabled={end.isPending}
          onPress={() => end.mutate('/')}
        >
          <LogOut aria-hidden className="size-4" strokeWidth={1.75} />
          Leave demo
        </Button>
      </div>
    </aside>
  );
}

/** A demo session without its data (setup was interrupted): finish it, or leave. */
export function DemoSetup() {
  const resume = useResumeDemo();
  const end = useEndDemo();
  const { mutate } = resume;
  useEffect(() => mutate(), [mutate]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-4">
      <Wordmark />
      {resume.isError ? (
        <>
          <InlineAlert tone="danger" title="Couldn’t finish setting up the demo">
            {resume.error.message}
          </InlineAlert>
          <div className="flex gap-2">
            <Button variant="primary" onPress={() => resume.mutate()}>
              Try again
            </Button>
            <Button variant="ghost" isPending={end.isPending} onPress={() => end.mutate('/')}>
              Leave demo
            </Button>
          </div>
        </>
      ) : (
        <p className="flex items-center gap-3 text-ink-muted" role="status">
          <Spinner className="text-ink-subtle" />
          Setting up the demo with example data…
        </p>
      )}
    </main>
  );
}
