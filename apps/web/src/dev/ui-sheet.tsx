import { useState } from 'react';
import { SegmentedControl } from '@/components/ui/choice';
import { useThemePreference } from '@/lib/theme';
import { Controls, DataDisplays, States } from './components-gallery';
import { ColorTokens, ShapeRules, TypeScale, TypefaceLab } from './foundations';
import { PreviewShell } from './preview-shell';
import type { ThemePreference } from '@monvora/shared';

function Section({
  id,
  title,
  note,
  children,
}: {
  id: string;
  title: string;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="border-t border-line py-10">
      <div className="mb-6 max-w-2xl">
        <h2 id={`${id}-title`} className="text-[15px] font-semibold text-ink">
          {title}
        </h2>
        <p className="mt-1 text-ink-muted">{note}</p>
      </div>
      {children}
    </section>
  );
}

/** Development-only review sheet for the design checkpoint. Not routed in production. */
export default function UiSheet() {
  const [theme, setTheme] = useThemePreference();
  const [font, setFont] = useState(
    () =>
      getComputedStyle(document.documentElement)
        .getPropertyValue('--font-family-ui')
        .trim()
        .replace(/['"]/g, '') || 'Hanken Grotesk Variable',
  );

  const selectFont = (family: string) => {
    setFont(family);
    document.documentElement.style.setProperty('--font-family-ui', `"${family}"`);
  };

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="sticky top-0 z-40 border-b border-line bg-canvas">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div>
            <p className="flex items-center gap-2 text-[15px] font-semibold tracking-tight text-ink">
              <span aria-hidden className="size-2.5 bg-brand" />
              Monvora
              <span className="font-normal text-ink-muted">Interface foundation</span>
            </p>
          </div>
          <SegmentedControl
            label="Theme"
            options={[
              { id: 'system', label: 'System' },
              { id: 'light', label: 'Light' },
              { id: 'dark', label: 'Dark' },
            ]}
            value={theme}
            onChange={(v) => setTheme(v as ThemePreference)}
          />
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
        <div className="py-10">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Ledger Ink, for review</h1>
          <p className="mt-2 max-w-2xl text-ink-muted">
            Monvora reads like a well-set financial statement: warm paper, ink figures, hairline
            rules instead of stacked cards, and one petrol accent spent only on actions, selection
            and progress. Everything below is real components with sample data.
          </p>
        </div>

        <Section
          id="preview"
          title="In context"
          note="The Overview at working density. Resize the window to see the tablet and phone layouts."
        >
          <PreviewShell />
        </Section>

        <Section
          id="color"
          title="Color"
          note="One warm grey family, one accent, and three meaning colors. Contrast is measured live against the canvas for the current theme."
        >
          <ColorTokens />
        </Section>

        <Section
          id="type"
          title="Type"
          note="A compact scale for dense financial screens. Body text is 14px; headings stay modest."
        >
          <TypeScale />
        </Section>

        <Section
          id="typeface"
          title="Typeface"
          note="Three candidates with real tabular figures. Pick one to apply it to the whole sheet."
        >
          <TypefaceLab selected={font} onSelect={selectFont} />
        </Section>

        <Section
          id="shape"
          title="Shape and rules"
          note="A fixed shape vocabulary. Nothing outside it."
        >
          <ShapeRules />
        </Section>

        <Section
          id="controls"
          title="Controls and feedback"
          note="Keyboard and screen-reader behaviour comes from React Aria. Tab through to see focus."
        >
          <Controls />
        </Section>

        <Section
          id="data"
          title="Money and data"
          note="Expenses are ink with a minus sign; income is green with a plus. Red is kept for problems."
        >
          <DataDisplays />
        </Section>

        <Section
          id="states"
          title="States"
          note="Every list ships with loading, empty and error states that keep the final layout’s shape."
        >
          <States />
        </Section>
      </main>
    </div>
  );
}
