/**
 * THE FACADE - the one object the rest of the game talks to for text.
 *
 * `t(key)` is what call sites use; `i18n` is the selector's side of it (the
 * list of languages, the current one, and the setter). The current code is a
 * MobX observable, so every `observer` component that renders a `t()` string
 * re-renders the moment the language changes - no reload, no remount.
 *
 * Holds no strings of its own: every owner keeps its text in `i18n/<code>.ts`
 * next to its code (see readme.md), and `registry.ts` collects it.
 */

import { makeAutoObservable, runInAction } from 'mobx';
import { LocalStorage } from '../core/localStorage';
import {
  ENGLISH, SOURCE_CODE, installTranslation, lineOf, onTextRegistered, registerText,
} from './registry';
import { builtInText, deferredText } from './sources';
import type { LanguageDataPack, LanguageLayer } from './layer';
import type { PackRepairs } from './packRepairs';
import type { ItemNameFixes } from './itemNames';
import type { DialogPageFixes } from './dialogPages';
import { LANGUAGE_LAYERS } from './layers';

const LANGUAGE_KEY = 'mu_language';

/** The one language that is always complete - the fallback for every other. */
const FALLBACK_CODE = SOURCE_CODE;

/**
 * Every owner's English table, by declaration merging: each owner's
 * `i18n/en.ts` adds itself (`'src/modules/party': typeof en`), so a misspelled
 * key does not compile and no central key list is kept by hand.
 */
export interface TextOwners {
  'src/i18n/text': typeof import('./text/en').default;
}

/** Every built-in key: the union of all owners' English keys. */
export type TextKey = { [O in keyof TextOwners]: keyof TextOwners[O] }[keyof TextOwners] & string;

// English is always available for server messages and line-by-line fallback.
for (const file of builtInText()) registerText(file.code, file.strings);

const deferred = deferredText(LANGUAGE_LAYERS);
const pending = new Map<string, Promise<void>>();

function loadTranslation(code: string): Promise<void> | undefined {
  const read = deferred.get(code);
  if (!read) return;
  let request = pending.get(code);
  if (!request) {
    request = read()
      .then(strings => {
        installTranslation(code, strings);
        deferred.delete(code);
      })
      .finally(() => pending.delete(code));
    pending.set(code, request);
  }
  return request;
}

type Params = Record<string, string | number>;

type Listener = (code: string) => void;

const listeners = new Set<Listener>();

/**
 * Called after the language changed. For the things `t()` cannot redraw on its
 * own: the `Data/Local/**` tables, which have to be fetched again in the new
 * language. UI text needs nothing - it is observable.
 */
export function onLanguageChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** `{name}` → `params.name`. Unknown placeholders are left alone. */
function fill(text: string, params?: Params): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (whole, key: string) =>
    key in params ? String(params[key]) : whole
  );
}

/**
 * Picks the entry a browser locale means: exact code first (`pt`), then an
 * alias (`pt-BR`), then the primary subtag (`pt-PT` → `pt`).
 */
function match(
  layers: readonly LanguageLayer[],
  locale: string
): LanguageLayer | undefined {
  const wanted = locale.toLowerCase();
  const primary = wanted.split('-')[0];

  return (
    layers.find(l => l.code.toLowerCase() === wanted) ??
    layers.find(l => l.aliases?.some(a => a.toLowerCase() === wanted)) ??
    layers.find(l => l.code.toLowerCase() === primary) ??
    layers.find(l => l.aliases?.some(a => a.toLowerCase().split('-')[0] === primary))
  );
}

type BootLanguage = {
  /** `?lang=` on the page address: the website sending the player in. */
  query: string | null;
  /** The language last picked in the game. */
  stored: string | null;
  /** The website's `mu_language` cookie, for a client served from another origin. */
  cookie: string | null;
  /** The browser's locales, in its own order of preference. */
  browser: readonly string[];
};

/**
 * The language a boot starts in: the website's link, then the one picked in the game, then the
 * website's cookie (first run only, so it never overrides an in-game choice), then the browser.
 * `fromLink` says the link chose it, so it is kept for the next boot.
 */
export function pickLanguage(
  layers: readonly LanguageLayer[],
  boot: BootLanguage
): { code: string; fromLink: boolean } {
  const linked = boot.query ? match(layers, boot.query) : undefined;
  if (linked) return { code: linked.code, fromLink: true };
  if (boot.stored && layers.some(l => l.code === boot.stored)) return { code: boot.stored, fromLink: false };
  for (const locale of [boot.cookie, ...boot.browser]) {
    const hit = locale ? match(layers, locale) : undefined;
    if (hit) return { code: hit.code, fromLink: false };
  }
  return { code: FALLBACK_CODE, fromLink: false };
}

/** `name` from `document.cookie`, or null. */
function cookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) {
      try {
        return decodeURIComponent(value.join('='));
      } catch {
        return null;
      }
    }
  }
  return null;
}

function bootLanguage(layers: readonly LanguageLayer[]) {
  return pickLanguage(layers, {
    query: typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('lang'),
    stored: LocalStorage.load(LANGUAGE_KEY),
    cookie: cookie(LANGUAGE_KEY),
    browser:
      typeof navigator === 'undefined'
        ? []
        : [...(navigator.languages ?? []), navigator.language].filter(Boolean),
  });
}

class I18n {
  private readonly layers: LanguageLayer[] = [...LANGUAGE_LAYERS];

  /** The active BCP-47 code. Observable - this is what redraws the UI. */
  private code = FALLBACK_CODE;
  private selection = 0;
  readonly ready: Promise<void>;

  /** Bumped by every `registerText`, so text that arrives late redraws too. */
  private revision = 0;

  constructor() {
    const picked = bootLanguage(this.layers);
    onTextRegistered(() => runInAction(() => this.revision++));

    // `t` and `translated` stay plain methods: MobX runs an action untracked,
    // and a `t()` that did not register a dependency would leave every string
    // on screen frozen at the language the component first rendered in.
    makeAutoObservable<this, 'layers' | 'selection'>(this, {
      layers: false,
      selection: false,
      ready: false,
      t: false,
      translated: false,
    });

    this.ready = this.select(picked.code, { boot: true, persist: picked.fromLink });
  }

  // ---- readers -----------------------------------------------------------

  /** The active code, e.g. `es`. */
  get language(): string {
    return this.code;
  }

  /** The active entry. Never undefined - falls back to English. */
  get current(): LanguageLayer {
    return (
      this.layers.find(l => l.code === this.code) ??
      this.layers.find(l => l.code === FALLBACK_CODE) ??
      this.layers[0]
    );
  }

  /** Every language, in `layers.ts` order - what the selector lists. */
  get languages(): readonly LanguageLayer[] {
    return this.layers;
  }

  /**
   * The `Data/Local/<folder>/` pack for the active language, or null when the
   * original never shipped one - `controllers/assets/mu/localData.ts` then reads `Eng`.
   */
  get dataPack(): LanguageDataPack | null {
    return this.current.dataPack ?? null;
  }

  /**
   * The code page the tables that `dataPack` resolves are written in. Whatever
   * pack answered a given file, this is the encoding to read it with; English
   * is ASCII either way.
   */
  get dataEncoding(): string {
    return this.current.dataPack?.encoding ?? 'utf-8';
  }

  /** Corrections for the active pack, if it is one of the damaged ones. */
  get dataRepairs(): PackRepairs | null {
    return this.current.dataPack?.repairs ?? null;
  }

  /** Item names the active pack gets wrong, keyed `"group/index"`. */
  get itemNameFixes(): ItemNameFixes | null {
    return this.current.dataPack?.itemNames ?? null;
  }

  /** Quest dialogue pages the active pack gets wrong, by page number. */
  get dialogPageFixes(): DialogPageFixes | null {
    return this.current.dataPack?.dialogPages ?? null;
  }

  /**
   * One line of text. `params` fills `{named}` holes; the `%s` / `%d` lines
   * kept from the original client are spliced by their own call sites.
   */
  t(key: TextKey, params?: Params): string {
    void this.revision;
    const line = lineOf(this.current.code, key) ?? ENGLISH[key] ?? key;
    return fill(line, params);
  }

  /** Has this language actually translated the key, or is English showing? */
  translated(key: TextKey): boolean {
    void this.revision;
    return lineOf(this.current.code, key) !== undefined;
  }

  // ---- commands ----------------------------------------------------------

  setLanguage(code: string): Promise<void> {
    return this.select(code, { boot: false, persist: true });
  }

  private async select(code: string, { boot, persist }: { boot: boolean; persist: boolean }): Promise<void> {
    if (!this.layers.some(l => l.code === code)) return;
    // Reselecting the active language also cancels a slower earlier choice.
    const selection = ++this.selection;
    if (!boot && code === this.code) return;

    const request = loadTranslation(code);
    if (request) {
      try {
        await request;
      } catch (error) {
        if (selection !== this.selection) return;
        console.warn(`Could not load language ${code}`, error);
        if (boot) this.applyDocumentLanguage();
        return;
      }
      if (selection !== this.selection) return;
    }

    runInAction(() => {
      this.code = code;
      if (persist) LocalStorage.save(LANGUAGE_KEY, code);
      this.applyDocumentLanguage();
    });

    if (!boot) {
      for (const listener of listeners) listener(code);
    }
  }

  /** Runtime add (a version pack, a mod); returns the unregister. */
  register(layer: LanguageLayer): () => void {
    this.layers.push(layer);
    return () => {
      const at = this.layers.indexOf(layer);
      if (at >= 0) this.layers.splice(at, 1);
    };
  }

  /**
   * `<html lang>` (so the browser hyphenates and spell-checks correctly) and
   * the font stack the language needs, as a custom property the UI stylesheet
   * puts in front of the MU face.
   */
  private applyDocumentLanguage(): void {
    if (typeof document === 'undefined') return;

    const layer = this.current;
    const root = document.documentElement;

    root.lang = layer.code;

    // Removed rather than blanked: an empty custom property is fragile through
    // minifiers, and `var(--mu-script-font, Tahoma)` already reads right when
    // nothing is set.
    if (layer.font) root.style.setProperty('--mu-script-font', layer.font);
    else root.style.removeProperty('--mu-script-font');

    // Not `dir`, which would mirror every window: root.less turns only the text.
    if (layer.direction) root.dataset.textDirection = layer.direction;
    else delete root.dataset.textDirection;
  }
}

export const i18n = new I18n();

// Dev only: a language that has fallen behind the catalogue shows English for
// the keys it is missing, which is easy to miss on screen. Say so once.
if (import.meta.env?.DEV && !deferred.size) {
  const keys = Object.keys(ENGLISH);

  for (const layer of LANGUAGE_LAYERS) {
    if (layer.code === FALLBACK_CODE) continue;
    const missing = keys.filter(key => lineOf(layer.code, key) === undefined);
    if (missing.length) {
      console.warn(
        `[i18n] ${layer.name} is missing ${missing.length} of ${keys.length} keys ` +
          `(showing English): ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? ' …' : ''}`
      );
    }
  }
}

/**
 * The call site's shorthand. Read inside an `observer` render (or any MobX
 * reaction) it re-runs on a language change; read at module scope it freezes,
 * so tables hold `TextKey`s and resolve them where they draw.
 */
export function t(key: TextKey, params?: Params): string {
  return i18n.t(key, params);
}

/**
 * Turns a `{ field: TextKey }` map into `{ field: string }` where every read is
 * live. For the text tables the game already had (`EVENT_TEXT`, `MASTER_TEXT`,
 * the `layout.ts` labels): the shape and every call site stay as they were, and
 * the strings start following the selector.
 */
export function textTable<T extends Record<string, TextKey>>(
  keys: T
): Readonly<Record<keyof T, string>> {
  const out = {} as Record<keyof T, string>;

  for (const field of Object.keys(keys) as (keyof T)[]) {
    Object.defineProperty(out, field, {
      enumerable: true,
      get: () => t(keys[field]),
    });
  }

  return out;
}

/**
 * `registerText(code, strings)`: adds or replaces lines of one language at run
 * time (a streamed module's text). Only English is required; other languages
 * fall back to it line by line, and an unknown key shows as itself.
 */
export { registerText };

/** The English line of every key: the key list and the fallback. Live. */
export const EN_TEXT = ENGLISH as Readonly<Record<TextKey, string>>;

export type { LanguageLayer, FlagRegion } from './layer';
export type { TextStrings } from './registry';
