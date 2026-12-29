// Resolves the app's UI text keys (as used by capture-list steps) to the label
// shown in a docs language, so one step works in English and Indonesian.
import type { DocsLanguage, ScreenStep, Screenshot, Target } from '../../docs/src/screenshots.ts';
import { dict as en } from '../../src/i18n/en.ts';
import { dict as id } from '../../src/i18n/id.ts';

const DICTIONARIES: Record<DocsLanguage, unknown> = { en, id };

/**
 * Pattern for the label of `key` in `lang`; `{{placeholders}}` match any text.
 * It matches the whole text unless `partial` (a `<label>` wrapping its field also
 * holds the field's text, such as a select's options).
 */
export function uiTextPattern(key: string, lang: DocsLanguage, { partial = false } = {}): RegExp {
  const text = key.split('.').reduce<unknown>(
    (node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined),
    DICTIONARIES[lang],
  );
  if (typeof text !== 'string') throw new Error(`"${key}" is not a UI text key in src/i18n/${lang}.ts`);
  const parts = text.split(/\{\{\s*\w+\s*\}\}/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(partial ? parts.join('.*') : `^\\s*${parts.join('.*')}\\s*$`);
}

/** Every UI text key the capture list's steps refer to. */
export function screenshotUiTextKeys(entries: readonly Screenshot[]): string[] {
  const keys = new Set<string>();
  const add = (target: Target) => {
    if (typeof target === 'string') return;
    keys.add('name' in target ? target.name : target.label);
  };
  for (const entry of entries) {
    if (entry.source !== 'app') continue;
    for (const step of entry.screen.steps ?? []) stepTargets(step).forEach(add);
  }
  return [...keys];
}

export function stepTargets(step: ScreenStep): Target[] {
  if ('click' in step) return [step.click];
  if ('fill' in step) return [step.fill];
  if ('select' in step) return [step.select];
  if ('upload' in step) return [step.upload];
  if ('press' in step) return [step.press];
  if ('hold' in step) return [step.hold, step.until];
  return [step.waitFor];
}
