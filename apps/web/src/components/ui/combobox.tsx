import { ChevronDown } from 'lucide-react';
import {
  Button,
  ComboBox as RACComboBox,
  FieldError,
  Input,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Text,
  useFilter,
  type Key,
} from 'react-aria-components';
import { cn } from '@/lib/cn';
import { inputClass, labelClass } from './field';

export interface ComboOption {
  id: string;
  label: string;
}

/** Searchable single choice for long lists (e.g. time zones). */
export function ComboBox({
  label,
  name,
  options,
  value,
  onChange,
  description,
  errorMessage,
  placeholder,
  className,
}: {
  label: string;
  name?: string;
  options: readonly ComboOption[];
  value: string;
  onChange: (id: string) => void;
  description?: string;
  errorMessage?: string;
  placeholder?: string;
  className?: string;
}) {
  const { contains } = useFilter({ sensitivity: 'base' });
  return (
    <RACComboBox
      name={name}
      defaultItems={options}
      selectedKey={value || null}
      onSelectionChange={(key: Key | null) => key != null && onChange(String(key))}
      defaultFilter={(text, input) => contains(text.replace(/_/g, ' '), input.replace(/_/g, ' '))}
      menuTrigger="focus"
      isInvalid={Boolean(errorMessage)}
      className={cn('flex flex-col gap-1.5', className)}
    >
      <Label className={labelClass}>{label}</Label>
      <div className="relative">
        <Input placeholder={placeholder} className={cn(inputClass, 'pr-9')} />
        <Button className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-ink-muted outline-none">
          <ChevronDown aria-hidden className="size-4" strokeWidth={1.75} />
        </Button>
      </div>
      {description && (
        <Text slot="description" className="text-xs text-ink-muted">
          {description}
        </Text>
      )}
      <FieldError className="text-xs text-negative">{errorMessage}</FieldError>
      <Popover
        offset={4}
        className="min-w-(--trigger-width) rounded-overlay border border-line bg-surface p-1 shadow-overlay outline-none data-entering:animate-pop-in data-exiting:animate-pop-out"
      >
        <ListBox<ComboOption> className="max-h-64 overflow-auto outline-none">
          {(item) => (
            <ListBoxItem
              id={item.id}
              textValue={item.label}
              className="cursor-default rounded-control px-2.5 py-2 text-sm text-ink outline-none data-focused:bg-sunken data-selected:font-medium data-selected:text-brand"
            >
              {item.label}
            </ListBoxItem>
          )}
        </ListBox>
      </Popover>
    </RACComboBox>
  );
}
