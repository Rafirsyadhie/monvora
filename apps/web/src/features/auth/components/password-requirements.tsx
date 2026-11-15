import { Check, Circle } from 'lucide-react';
import { cn } from '@/lib/cn';
import { PASSWORD_MIN, passwordChecks } from '../schemas';

/** Live checklist under a new-password field. Meets the server's rules exactly. */
export function PasswordRequirements({ password, id }: { password: string; id?: string }) {
  const checks = passwordChecks(password);
  const items = [
    { met: checks.length, label: `At least ${PASSWORD_MIN} characters` },
    { met: checks.letterAndNumber, label: 'A letter and a number' },
  ];
  return (
    <ul id={id} className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {items.map((item) => (
        <li
          key={item.label}
          className={cn(
            'flex items-center gap-1.5 transition-colors duration-150',
            item.met ? 'text-positive' : 'text-ink-muted',
          )}
        >
          {item.met ? (
            <Check aria-hidden className="size-3.5" strokeWidth={2.5} />
          ) : (
            <Circle aria-hidden className="size-3" strokeWidth={2} />
          )}
          {item.label}
          <span className="sr-only">{item.met ? '(done)' : '(not yet)'}</span>
        </li>
      ))}
    </ul>
  );
}
