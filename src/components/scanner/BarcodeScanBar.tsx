import { createSignal, Show } from 'solid-js';
import { IconBarcode, IconCamera } from '~/components/icons';
import { Button } from '~/components/ui/button';

export interface BarcodeScanBarProps {
  placeholder?: string;
  disabled?: boolean;
  onScan: (code: string) => void;
  onInput?: (value: string) => void;
  onOpenCamera?: () => void;
  addLabel?: string;
}

/** Drops C0 controls (U+0000–U+001F) and DEL (U+007F) that scanners append, such as CR, LF or GS. */
function stripControlChars(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code > 0x1f && code !== 0x7f) out += text[i];
  }
  return out;
}

export function BarcodeScanBar(props: BarcodeScanBarProps) {
  const [value, setValue] = createSignal('');
  let inputEl: HTMLInputElement | undefined;

  const submit = () => {
    const code = stripControlChars(value()).trim();
    if (!code || props.disabled) return;
    setValue('');
    props.onInput?.('');
    props.onScan(code);
    inputEl?.focus();
  };

  return (
    <div class="flex flex-wrap items-center gap-2">
      <div class="relative flex-1 min-w-56">
        <IconBarcode class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={inputEl}
          type="text"
          disabled={props.disabled}
          class="h-10 w-full rounded-md border bg-background pl-9 pr-3 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
          placeholder={props.placeholder ?? 'Scan barcode or type item code...'}
          value={value()}
          onInput={(e) => {
            const v = e.currentTarget.value;
            setValue(v);
            props.onInput?.(v);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Tab') {
              if (value().trim()) {
                e.preventDefault();
                submit();
              }
            }
          }}
          autocomplete="off"
        />
      </div>
      <Show when={props.onOpenCamera}>
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={props.disabled}
          onClick={() => props.onOpenCamera?.()}
          title="Scan with camera"
        >
          <IconCamera class="size-4" />
        </Button>
      </Show>
      <Button
        type="button"
        disabled={props.disabled || !value().trim()}
        onClick={submit}
      >
        {props.addLabel ?? 'Scan'}
      </Button>
    </div>
  );
}
