import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TextStrings } from './registry';

const { fetchText, save } = vi.hoisted(() => ({
  fetchText: vi.fn<(code: string) => Promise<TextStrings>>(),
  save: vi.fn(),
}));

vi.mock('../core/localStorage', () => ({ LocalStorage: { load: () => null, save } }));
vi.mock('./sources', () => ({
  builtInText: () => [{ code: 'en', strings: { 'common.cancel': 'Cancel', 'common.ok': 'OK' } }],
  deferredText: () => new Map(['fr', 'zh', 'ar'].map(code => [code, () => fetchText(code)])),
}));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.stubGlobal('location', { search: '?lang=en' });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('loads the linked locale at boot, keeping English for missing keys', async () => {
  vi.stubGlobal('location', { search: '?lang=zh-CN' });
  fetchText.mockResolvedValueOnce({ 'common.cancel': '取消' });
  const { i18n, t } = await import('./index');
  await i18n.ready;
  expect(fetchText.mock.calls).toEqual([['zh']]);
  expect(i18n.language).toBe('zh');
  expect(t('common.cancel')).toBe('取消');
  expect(t('common.ok')).toBe('OK');
  expect(save).toHaveBeenCalledWith('mu_language', 'zh');
});

it('stays in English after a failed boot request and allows a retry', async () => {
  vi.stubGlobal('location', { search: '?lang=fr' });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  fetchText.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ 'common.cancel': 'Annuler' });
  const { i18n, t } = await import('./index');
  await i18n.ready;
  expect(i18n.language).toBe('en');
  expect(save).not.toHaveBeenCalled();
  await i18n.setLanguage('fr');
  expect(t('common.cancel')).toBe('Annuler');
  expect(fetchText).toHaveBeenCalledTimes(2);
});

it('shares pending loads, keeps runtime overrides and ignores out-of-order completions', async () => {
  const { i18n, t, onLanguageChanged, registerText } = await import('./index');
  await i18n.ready;
  expect(fetchText).not.toHaveBeenCalled();
  save.mockClear();
  let finish: (value: TextStrings) => void = () => {};
  fetchText.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const seen: string[] = [];
  const stop = onLanguageChanged(code => seen.push(code + '/' + t('common.cancel')));
  const first = i18n.setLanguage('fr');
  const same = i18n.setLanguage('fr');
  expect(i18n.language).toBe('en');
  registerText('fr', { 'common.ok': 'Override' });
  fetchText.mockResolvedValueOnce({ 'common.cancel': '取消' });
  await i18n.setLanguage('zh');
  finish({ 'common.cancel': 'Annuler', 'common.ok': 'OK' });
  await Promise.all([first, same]);
  expect(i18n.language).toBe('zh');
  expect(save.mock.calls).toEqual([['mu_language', 'zh']]);
  await i18n.setLanguage('fr');
  expect(t('common.ok')).toBe('Override');
  expect(fetchText.mock.calls).toEqual([['fr'], ['zh']]);
  expect(seen).toEqual(['zh/取消', 'fr/Annuler']);
  stop();
});

it('lets reselecting the current language cancel an outstanding switch', async () => {
  const { i18n, onLanguageChanged } = await import('./index');
  await i18n.ready;
  const listener = vi.fn();
  const stop = onLanguageChanged(listener);
  fetchText.mockResolvedValueOnce({ 'common.cancel': 'Annuler' });
  const pending = i18n.setLanguage('fr');
  await i18n.setLanguage('en');
  await pending;
  expect(i18n.language).toBe('en');
  expect(listener).not.toHaveBeenCalled();
  stop();
});

it('preserves the current text and saved choice when a new language fails to load', async () => {
  const { i18n, t, onLanguageChanged } = await import('./index');
  await i18n.ready;
  fetchText.mockResolvedValueOnce({ 'common.cancel': '取消' });
  await i18n.setLanguage('zh');
  const listener = vi.fn();
  const stop = onLanguageChanged(listener);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  fetchText.mockRejectedValueOnce(new Error('offline'));
  await i18n.setLanguage('ar');
  expect(i18n.language).toBe('zh');
  expect(t('common.cancel')).toBe('取消');
  expect(save).toHaveBeenLastCalledWith('mu_language', 'zh');
  expect(listener).not.toHaveBeenCalled();
  stop();
});
